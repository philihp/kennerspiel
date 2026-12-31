defmodule Pds.Store do
  @moduledoc """
  The one process that owns the files on the SD card.

    * `blocks.log` holds each block one time, with its CID before it.
    * `events.log` holds one frame for each transaction: the events and the stream frames.

  A transaction is a pure function `fun.(state, load)` that returns `{reply, effects}`.
  The effects are `:blocks` (a map of CID to bytes), `:events` (see `Pds.State`) and `:frames`
  (the `{type, body}` messages for `com.atproto.sync.subscribeRepos`). The store writes the
  blocks first, then the events and frames as one frame, then it tells the subscribers.
  """
  use GenServer
  require Logger
  alias Pds.{Cbor, Cid, Log, State}

  @batch 200

  def start_link(opts), do: GenServer.start_link(__MODULE__, opts, name: __MODULE__)

  @spec state() :: State.t()
  def state, do: GenServer.call(__MODULE__, :state)

  @spec block(Cid.t()) :: binary | nil
  def block(cid), do: GenServer.call(__MODULE__, {:block, cid})

  @doc "Calls `fun.(state, load)` in the store process, for a read that needs blocks."
  def read(fun), do: GenServer.call(__MODULE__, {:read, fun}, 60_000)

  @spec transact((State.t(), (Cid.t() -> binary) -> {term, map})) :: term
  def transact(fun), do: GenServer.call(__MODULE__, {:transact, fun}, 60_000)

  @doc """
  Makes the caller a subscriber of the event stream.

  `cursor` is the last sequence number that the caller has, or `nil` for new events only.
  Returns `{:ok, frames}` (the caller then gets `{:firehose, frame}` messages),
  `{:more, frames, cursor}` (call again) or `{:error, :future_cursor}`.
  """
  def subscribe(cursor), do: GenServer.call(__MODULE__, {:subscribe, cursor, self()})

  # ---- server -----------------------------------------------------------------------------

  @impl true
  def init(opts) do
    dir = opts[:data_dir]
    index = :ets.new(:pds_blocks, [:set, :private])
    seqs = :ets.new(:pds_seqs, [:ordered_set, :private])

    {blocks, _} =
      Log.fold(Log.open(dir && Path.join(dir, "blocks.log")), nil, fn <<cid::binary-36, _::binary>>,
                                                                      place,
                                                                      _ ->
        :ets.insert(index, {cid, place})
      end)

    {events, state} =
      Log.fold(Log.open(dir && Path.join(dir, "events.log")), %State{}, fn payload, place, state ->
        {events, frames} = :erlang.binary_to_term(payload)
        Enum.each(frames, fn {seq, _} -> :ets.insert(seqs, {seq, place}) end)
        Enum.reduce(events, state, &State.apply(&2, &1))
      end)

    store = %{state: state, blocks: blocks, events: events, index: index, seqs: seqs, subs: %{}}

    {:ok,
     if(state.secret,
       do: store,
       else: commit(store, %{events: [{:secret, :crypto.strong_rand_bytes(32)}]})
     )}
  end

  @impl true
  def handle_call(:state, _from, store), do: {:reply, store.state, store}
  def handle_call({:block, cid}, _from, store), do: {:reply, load(store, cid), store}

  def handle_call({:read, fun}, _from, store) do
    {:reply, fun.(store.state, &fetch!(store, &1)), store}
  catch
    kind, reason ->
      Logger.error("read failed: " <> Exception.format(kind, reason, __STACKTRACE__))
      {:reply, {:error, :internal}, store}
  end

  def handle_call({:transact, fun}, _from, store) do
    {reply, effects} = fun.(store.state, &fetch!(store, &1))
    {:reply, reply, commit(store, effects)}
  catch
    kind, reason ->
      Logger.error("transaction failed: " <> Exception.format(kind, reason, __STACKTRACE__))
      {:reply, {:error, :internal}, store}
  end

  def handle_call({:subscribe, cursor, _pid}, _from, %{state: %{seq: seq}} = store)
      when is_integer(cursor) and cursor > seq,
      do: {:reply, {:error, :future_cursor}, store}

  def handle_call({:subscribe, cursor, pid}, _from, store) do
    frames = if cursor, do: backlog(store, cursor), else: []

    if length(frames) > @batch do
      frames = Enum.take(frames, @batch)
      {:reply, {:more, Enum.map(frames, &elem(&1, 1)), frames |> List.last() |> elem(0)}, store}
    else
      subs = Map.put_new_lazy(store.subs, pid, fn -> Process.monitor(pid) end)
      {:reply, {:ok, Enum.map(frames, &elem(&1, 1))}, %{store | subs: subs}}
    end
  end

  @impl true
  def handle_info({:DOWN, _ref, :process, pid, _}, store),
    do: {:noreply, %{store | subs: Map.delete(store.subs, pid)}}

  def handle_info(_, store), do: {:noreply, store}

  defp load(%{index: index, blocks: blocks}, cid) do
    case :ets.lookup(index, Cid.bytes(cid)) do
      [{_, place}] -> blocks |> Log.read(place) |> binary_part(36, elem(place, 1) - 36)
      [] -> nil
    end
  end

  defp fetch!(store, cid), do: load(store, cid) || raise("no block #{cid}")

  # At most `@batch + 1` frames after `cursor`, in sequence.
  defp backlog(%{seqs: seqs, events: events}, cursor) do
    seqs
    |> :ets.select([{{:"$1", :"$2"}, [{:>, :"$1", cursor}], [:"$2"]}], @batch + 1)
    |> case do
      {places, _} -> places
      :"$end_of_table" -> []
    end
    |> Enum.uniq()
    |> Enum.flat_map(&(events |> Log.read(&1) |> :erlang.binary_to_term() |> elem(1)))
    |> Enum.filter(fn {seq, _} -> seq > cursor end)
    |> Enum.take(@batch + 1)
  end

  defp commit(store, effects) do
    new =
      effects
      |> Map.get(:blocks, %{})
      |> Enum.reject(fn {cid, _} -> :ets.member(store.index, Cid.bytes(cid)) end)
      |> Enum.map(fn {cid, bytes} -> Cid.bytes(cid) <> bytes end)

    {blocks, places} = Log.append(store.blocks, new)

    new
    |> Enum.zip(places)
    |> Enum.each(fn {<<cid::binary-36, _::binary>>, place} ->
      :ets.insert(store.index, {cid, place})
    end)

    {frames, seq} =
      effects
      |> Map.get(:frames, [])
      |> Enum.map_reduce(store.state.seq, fn {type, body}, seq ->
        frame = Cbor.encode(%{"op" => 1, "t" => type}) <> Cbor.encode(Map.put(body, "seq", seq + 1))
        {{seq + 1, frame}, seq + 1}
      end)

    events = Map.get(effects, :events, []) ++ if(frames == [], do: [], else: [{:seq, seq}])
    durable = Enum.filter(events, &State.durable?/1)

    {log, places} =
      if durable == [] and frames == [],
        do: {store.events, []},
        else: Log.append(store.events, [:erlang.term_to_binary({durable, frames})])

    for {seq, _} <- frames, place <- places, do: :ets.insert(store.seqs, {seq, place})
    for {_, frame} <- frames, pid <- Map.keys(store.subs), do: send(pid, {:firehose, frame})

    %{
      store
      | blocks: blocks,
        events: log,
        state: Enum.reduce(events, store.state, &State.apply(&2, &1))
    }
  end
end
