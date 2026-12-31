defmodule Pds.Records do
  @moduledoc "Reads and writes of the records of one account. All functions are pure."
  alias Pds.{Cid, Firehose, Lex, Mst, Repo, State, Tid}

  @nsid ~r/^[a-zA-Z]([a-zA-Z0-9-]{0,62})?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,62})?){2,}$/
  @rkey ~r/^[a-zA-Z0-9._:~-]{1,512}$/

  def nsid?(text), do: is_binary(text) and byte_size(text) <= 317 and Regex.match?(@nsid, text)
  def rkey?(text), do: is_binary(text) and text not in [".", ".."] and Regex.match?(@rkey, text)

  @doc """
  Changes the JSON of a write into a write for `Pds.Repo`.

  The record gets its `$type` when it has none. Errors: `:bad_collection`, `:bad_rkey`,
  `:bad_record`.
  """
  @spec prepare(:create | :update | :delete, term, term, term) ::
          {:ok, Repo.write()} | {:error, atom}
  def prepare(action, collection, rkey, record \\ nil) do
    cond do
      not nsid?(collection) ->
        {:error, :bad_collection}

      not rkey?(rkey) ->
        {:error, :bad_rkey}

      action == :delete ->
        {:ok, {:delete, collection, rkey}}

      not is_map(record) ->
        {:error, :bad_record}

      Map.get(record, "$type", collection) != collection ->
        {:error, :bad_record}

      true ->
        with {:ok, data} <- Lex.from_json(Map.put(record, "$type", collection)),
             do: {:ok, {action, collection, rkey, data}},
             else: (_ -> {:error, :bad_record})
    end
  end

  @doc """
  Applies writes to the repository of `did` and makes the stream event.

  `swap` is the CID text that the last commit must have, or `nil`.
  Errors: `:no_repo`, `:bad_swap`, `{:exists, path}`, `{:missing, path}`.
  """
  def write(%State{} = state, load, did, writes, now, swap \\ nil) do
    head = Map.get(state.heads, did)
    account = Map.get(state.accounts, did)

    cond do
      head == nil or account == nil ->
        {{:error, :no_repo}, %{}}

      swap != nil and swap != Cid.encode(head.commit) ->
        {{:error, :bad_swap}, %{}}

      true ->
        context = %{did: did, key: account.key, rev: Tid.next(head.rev, now, 0), load: load}

        case Repo.apply_writes(head, writes, context) do
          {:ok, result} ->
            {{:ok, result},
             %{
               events: [{:head, did, result.head}],
               blocks: result.blocks,
               frames: [Firehose.commit(did, result, now)]
             }}

          error ->
            {error, %{}}
        end
    end
  end

  def uri(did, path), do: "at://" <> did <> "/" <> path

  @doc "One record as `%{uri, cid, value}` with JSON data, or `nil`."
  def get(%State{} = state, load, did, collection, rkey) do
    path = collection <> "/" <> rkey

    with %{data: data} <- Map.get(state.heads, did), %Cid{} = cid <- Mst.get(data, path, load) do
      view(did, path, cid, load)
    else
      _ -> nil
    end
  end

  defp view(did, path, cid, load),
    do: %{
      "uri" => uri(did, path),
      "cid" => Cid.encode(cid),
      "value" => cid |> load.() |> Pds.Cbor.decode!() |> Lex.to_json()
    }

  @doc """
  The records of a collection, the newest record key first. `options` has `:limit`, `:cursor`
  (the record key of the last record of the page before) and `:reverse`.
  """
  def list(%State{} = state, load, did, collection, options \\ %{}) do
    limit = options |> Map.get(:limit, 50) |> max(1) |> min(100)
    cursor = Map.get(options, :cursor)
    reverse = Map.get(options, :reverse, false)
    prefix = collection <> "/"

    after_cursor = fn {path, _} ->
      cursor == nil or if(reverse, do: path > prefix <> cursor, else: path < prefix <> cursor)
    end

    case Map.get(state.heads, did) do
      nil ->
        nil

      %{data: data} ->
        page =
          data
          |> Mst.list(load, prefix)
          |> then(&if(reverse, do: &1, else: Enum.reverse(&1)))
          |> Enum.filter(after_cursor)
          |> Enum.take(limit)

        records = Enum.map(page, fn {path, cid} -> view(did, path, cid, load) end)

        next =
          if length(page) == limit,
            do: page |> List.last() |> elem(0) |> String.replace_prefix(prefix, "")

        if next, do: %{"records" => records, "cursor" => next}, else: %{"records" => records}
    end
  end

  @doc "The names of the collections of a repository."
  def collections(%State{} = state, load, did) do
    case Map.get(state.heads, did) do
      nil ->
        []

      %{data: data} ->
        data
        |> Mst.list(load)
        |> Enum.map(&(&1 |> elem(0) |> String.split("/") |> hd()))
        |> Enum.uniq()
    end
  end
end
