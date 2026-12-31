defmodule Pds.Firehose do
  @moduledoc "The messages of `com.atproto.sync.subscribeRepos`. The store adds `seq`."
  alias Pds.Car

  @spec time(integer) :: String.t()
  def time(micros),
    do:
      micros
      |> DateTime.from_unix!(:microsecond)
      |> DateTime.truncate(:millisecond)
      |> DateTime.to_iso8601()

  @doc "A commit with the new blocks and the proof blocks, thus a reader can check `prevData`."
  def commit(did, result, now) do
    {"#commit",
     %{
       "repo" => did,
       "commit" => result.head.commit,
       "rev" => result.head.rev,
       "since" => result.since,
       "blocks" => {:bytes, Car.encode(result.head.commit, Map.merge(result.blocks, result.proof))},
       "ops" => Enum.map(result.ops, &op/1),
       "blobs" => [],
       "rebase" => false,
       "tooBig" => false,
       "time" => time(now)
     }
     |> put_some("prevData", result.prev_data)}
  end

  defp op(%{action: action, path: path, cid: cid, prev: prev}),
    do: put_some(%{"action" => Atom.to_string(action), "path" => path, "cid" => cid}, "prev", prev)

  defp put_some(map, _key, nil), do: map
  defp put_some(map, key, value), do: Map.put(map, key, value)

  def identity(did, handle, now),
    do: {"#identity", %{"did" => did, "handle" => handle, "time" => time(now)}}

  def account(did, active, now),
    do: {"#account", %{"did" => did, "active" => active, "time" => time(now)}}

  @doc "The error message for a cursor that is later than the last event."
  def future_cursor,
    do:
      Pds.Cbor.encode(%{"op" => -1}) <>
        Pds.Cbor.encode(%{"error" => "FutureCursor", "message" => "The cursor is in the future."})
end
