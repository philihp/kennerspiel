defmodule Pds.Accounts do
  @moduledoc """
  Accounts: a DID, a handle, a password and the signing key of the repository.

  The functions that take `state` are pure and return `{reply, effects}` for `Pds.Store`.
  """
  alias Pds.{Firehose, Keys, Repo, State, Tid}

  @iterations 100_000
  @label ~S"[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?"
  @handle Regex.compile!("^(#{@label}\\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$")

  @doc "A handle must be the host name of the server or a name below it."
  @spec valid_handle?(term, String.t()) :: boolean
  def valid_handle?(handle, hostname) when is_binary(handle),
    do:
      byte_size(handle) <= 253 and Regex.match?(@handle, handle) and
        (handle == hostname or String.ends_with?(handle, "." <> hostname))

  def valid_handle?(_, _), do: false

  @spec hash(String.t(), binary) :: binary
  def hash(password, salt), do: :crypto.pbkdf2_hmac(:sha256, password, salt, @iterations, 32)

  @doc "Checks a password. The time does not show how much of the hash is equal."
  @spec password?(map | nil, term) :: boolean
  def password?(%{password: {salt, hash}}, password) when is_binary(password),
    do: :crypto.hash_equals(hash, hash(password, salt))

  def password?(_, _), do: false

  @doc """
  Makes an account with an empty repository.

  `params` has `:did`, `:handle`, `:password`, `:key` and `:salt`. The caller makes the DID
  (see `Pds.Did`), because a `did:plc` needs a network call.
  """
  def create(%State{} = state, load, %{did: did, handle: handle} = params, now) do
    cond do
      State.account(state, handle) ->
        {{:error, :handle_taken}, %{}}

      State.account(state, did) ->
        {{:error, :did_taken}, %{}}

      true ->
        account = %{
          did: did,
          handle: handle,
          key: params.key,
          rotation_key: Map.get(params, :rotation_key),
          password: {params.salt, hash(params.password, params.salt)},
          created_at: now,
          active: true
        }

        context = %{did: did, key: params.key, rev: Tid.encode(now), load: load}
        {:ok, result} = Repo.apply_writes(nil, [], context)

        {{:ok, account},
         %{
           events: [{:account, account}, {:head, did, result.head}],
           blocks: result.blocks,
           frames: [
             Firehose.identity(did, handle, now),
             Firehose.account(did, true, now),
             Firehose.commit(did, result, now)
           ]
         }}
    end
  end

  @doc "A new signing key and salt, from the random source of the system."
  def secrets(curve \\ :p256), do: %{key: Keys.generate(curve), salt: :crypto.strong_rand_bytes(16)}
end
