defmodule Pds.Admin do
  @moduledoc """
  Commands for the shell of the board.

      iex> Pds.Admin.create_account("alice.pds.example.com", "a long password")
      {:ok, "did:web:alice.pds.example.com"}
  """
  alias Pds.{Api, Store}

  @doc "Makes an account. The handle must be the host name of the server or a name below it."
  def create_account(handle, password) do
    with {:ok, account} <- Api.create_account(handle, password, Pds.context()),
         do: {:ok, account.did}
  end

  @doc "The accounts as `{handle, did, rev}`."
  def accounts do
    state = Store.state()

    state.accounts
    |> Map.values()
    |> Enum.map(&{&1.handle, &1.did, state.heads[&1.did].rev})
    |> Enum.sort()
  end
end
