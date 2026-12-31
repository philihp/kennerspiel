defmodule Pds.Sessions do
  @moduledoc """
  Tokens. An access token lives for a short time and the server keeps no record of it.
  A refresh token points to a session in the state, and each refresh replaces the session.
  """
  alias Pds.{Jwt, State}

  @access 7_200
  @legacy 90 * 86_400
  @oauth_access 3_600
  @oauth 14 * 86_400

  defp id(rand), do: Base.url_encode64(rand.(18), padding: false)

  @doc "The tokens of `com.atproto.server.createSession`. Returns `{tokens, events}`."
  def legacy(did, %{now: now, rand: rand, secret: secret, config: config}) do
    seconds = div(now, 1_000_000)
    id = id(rand)
    claims = %{"sub" => did, "aud" => "did:web:" <> config.hostname, "iat" => seconds}
    access = Map.merge(claims, %{"scope" => "com.atproto.access", "exp" => seconds + @access})

    refresh =
      Map.merge(claims, %{"scope" => "com.atproto.refresh", "jti" => id, "exp" => seconds + @legacy})

    {%{
       "accessJwt" => Jwt.sign(access, secret, "at+jwt"),
       "refreshJwt" => Jwt.sign(refresh, secret, "refresh+jwt")
     }, [{:session, id, %{did: did, kind: :legacy, exp: seconds + @legacy}}]}
  end

  @doc """
  The token response of the OAuth token endpoint. `grant` has `:did`, `:client_id`, `:scope`
  and `:jkt`. `until` is the end of the session: the first sign-in sets it.
  """
  def oauth(%{did: did, client_id: client_id, scope: scope, jkt: jkt} = grant, %{
        now: now,
        rand: rand,
        secret: secret,
        config: config
      }) do
    seconds = div(now, 1_000_000)
    until = Map.get(grant, :exp, seconds + @oauth)
    id = id(rand)

    access = %{
      "iss" => config.public_url,
      "aud" => config.public_url,
      "sub" => did,
      "scope" => scope,
      "client_id" => client_id,
      "cnf" => %{"jkt" => jkt},
      "jti" => id(rand),
      "iat" => seconds,
      "exp" => seconds + @oauth_access
    }

    refresh = %{"sub" => did, "jti" => id, "scope" => "refresh", "iat" => seconds, "exp" => until}

    {%{
       "access_token" => Jwt.sign(access, secret, "at+jwt"),
       "token_type" => "DPoP",
       "expires_in" => @oauth_access,
       "refresh_token" => Jwt.sign(refresh, secret, "refresh+jwt"),
       "scope" => scope,
       "sub" => did
     },
     [
       {:session, id,
        %{did: did, kind: :oauth, client_id: client_id, scope: scope, jkt: jkt, exp: until}}
     ]}
  end

  @doc "The session of a refresh token, when the token and the session are good."
  @spec find(State.t(), term, integer) :: {:ok, id :: String.t(), map} | :error
  def find(%State{secret: secret, sessions: sessions}, token, seconds) do
    with {:ok, %{"jti" => id, "sub" => did}} <- Jwt.verify(token, secret, "refresh+jwt"),
         %{did: ^did, exp: exp} = session when exp > seconds <- Map.get(sessions, id) do
      {:ok, id, session}
    else
      _ -> :error
    end
  end
end
