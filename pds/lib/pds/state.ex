defmodule Pds.State do
  @moduledoc """
  All data of the server that is not a block: accounts, repository heads and sessions.

  The state is the result of all events in the event log: `apply/2` is the only function that
  changes it. Events that start with `:request` or `:code` live for minutes, thus they are
  not written to the log.
  """
  defstruct secret: nil,
            seq: 0,
            accounts: %{},
            handles: %{},
            heads: %{},
            sessions: %{},
            requests: %{},
            codes: %{}

  @type t :: %__MODULE__{}
  @type event ::
          {:secret, binary}
          | {:seq, pos_integer}
          | {:account, map}
          | {:head, did :: String.t(), Pds.Repo.head()}
          | {:session, id :: String.t(), map | nil}
          | {:request, id :: String.t(), map | nil}
          | {:code, code :: String.t(), map | nil}

  @spec apply(t, event) :: t
  def apply(state, {:secret, secret}), do: %{state | secret: secret}
  def apply(state, {:seq, seq}), do: %{state | seq: seq}

  def apply(state, {:account, %{did: did, handle: handle} = account}) do
    handles = state.handles |> Map.reject(fn {_, d} -> d == did end) |> Map.put(handle, did)
    %{state | accounts: Map.put(state.accounts, did, account), handles: handles}
  end

  def apply(state, {:head, did, head}), do: %{state | heads: Map.put(state.heads, did, head)}

  def apply(state, {:session, id, session}),
    do: %{state | sessions: put(state.sessions, id, session)}

  def apply(state, {:request, id, request}),
    do: %{state | requests: put(state.requests, id, request)}

  def apply(state, {:code, code, grant}), do: %{state | codes: put(state.codes, code, grant)}

  defp put(map, key, nil), do: Map.delete(map, key)
  defp put(map, key, value), do: Map.put(map, key, value)

  @spec durable?(event) :: boolean
  def durable?(event), do: elem(event, 0) not in [:request, :code]

  @doc "The account of a DID or a handle."
  @spec account(t, String.t()) :: map | nil
  def account(state, "did:" <> _ = did), do: Map.get(state.accounts, did)

  def account(state, handle),
    do: Map.get(state.accounts, Map.get(state.handles, String.downcase(handle)))
end
