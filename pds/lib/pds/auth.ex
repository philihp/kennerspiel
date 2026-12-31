defmodule Pds.Auth do
  @moduledoc """
  Who sends a request, and what the token permits.

    * `Authorization: Bearer` is a session token from `com.atproto.server.createSession`.
      It permits all.
    * `Authorization: DPoP` is an OAuth access token. Its scope limits the writes.
  """
  alias Pds.{Dpop, Jwt}

  @type grant :: %{did: String.t(), scope: :full | [String.t()]}

  @spec authenticate(map, map) ::
          {:ok, grant} | {:error, :no_token | :bad_token | :expired | :use_dpop_nonce}
  def authenticate(%{headers: headers} = request, %{now: now, secret: secret, config: config}) do
    seconds = div(now, 1_000_000)

    case Map.get(headers, "authorization", "") do
      "Bearer " <> token ->
        case Jwt.verify(token, secret, "at+jwt") do
          {:ok, %{"scope" => "com.atproto.access", "sub" => did, "exp" => exp}}
          when exp > seconds ->
            {:ok, %{did: did, scope: :full}}

          {:ok, %{"scope" => "com.atproto.access"}} ->
            {:error, :expired}

          _ ->
            {:error, :bad_token}
        end

      "DPoP " <> token ->
        expect = %{
          method: request.method,
          url: config.public_url <> request.path,
          seconds: seconds,
          secret: secret,
          token: token
        }

        with {:ok, %{"cnf" => %{"jkt" => jkt}, "sub" => did, "scope" => scope, "exp" => exp}}
             when exp > seconds <-
               Jwt.verify(token, secret, "at+jwt"),
             {:ok, ^jkt} <- Dpop.verify(Map.get(headers, "dpop"), expect) do
          {:ok, %{did: did, scope: String.split(scope)}}
        else
          {:error, :use_dpop_nonce} -> {:error, :use_dpop_nonce}
          _ -> {:error, :bad_token}
        end

      _ ->
        {:error, :no_token}
    end
  end

  @doc "Does the scope permit `action` (`:create`, `:update`, `:delete`) on a collection?"
  @spec permits?(:full | [String.t()], atom, String.t()) :: boolean
  def permits?(:full, _action, _collection), do: true

  def permits?(scopes, action, collection),
    do: "atproto" in scopes and Enum.any?(scopes, &permit?(&1, Atom.to_string(action), collection))

  defp permit?("transition:generic", _action, _collection), do: true

  defp permit?("repo" <> rest, action, collection) do
    {target, query} =
      case String.split(rest, "?", parts: 2) do
        [":" <> target, query] -> {[target], query}
        [":" <> target] -> {[target], ""}
        ["", query] -> {[], query}
        _ -> {:none, ""}
      end

    pairs = query |> URI.query_decoder() |> Enum.to_list()

    collections =
      if target == :none, do: [], else: target ++ for({"collection", value} <- pairs, do: value)

    actions = for {"action", value} <- pairs, do: value

    Enum.any?(collections, &(&1 in ["*", collection])) and (actions == [] or action in actions)
  end

  defp permit?(_, _, _), do: false
end
