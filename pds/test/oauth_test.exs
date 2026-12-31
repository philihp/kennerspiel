defmodule Pds.OAuthTest do
  use Pds.ApiCase
  alias Pds.{Auth, Dpop, Json, Keys}
  alias Pds.OAuth.Client

  @game "com.kennerspiel.ora.game"
  @move "com.kennerspiel.ora.move"
  @client_id "https://kennerspiel.test/at/client-metadata.json"
  @redirect "https://kennerspiel.test/at/callback"
  @scope "atproto repo:#{@game}?action=create repo:#{@move}?action=create"
  @metadata %{
    "client_id" => @client_id,
    "client_name" => "Kennerspiel <test>",
    "redirect_uris" => [@redirect],
    "scope" => @scope,
    "grant_types" => ["authorization_code", "refresh_token"],
    "response_types" => ["code"],
    "token_endpoint_auth_method" => "none",
    "application_type" => "web",
    "dpop_bound_access_tokens" => true
  }

  defp web(metadata \\ @metadata),
    do: %{get: fn @client_id -> {:ok, 200, Json.encode(metadata)} end}

  defp url(path), do: "https://pds.test" <> path
  defp nonce, do: get("/xrpc/_health").headers["dpop-nonce"]
  defp verifier, do: "verifier-of-43-characters-or-more-0123456789abc"
  defp challenge, do: b64(:crypto.hash(:sha256, verifier()))

  defp par(key, change \\ %{}, context \\ web()) do
    body =
      Map.merge(
        %{
          client_id: @client_id,
          redirect_uri: @redirect,
          response_type: "code",
          code_challenge: challenge(),
          code_challenge_method: "S256",
          state: "state-1",
          scope: @scope,
          login_hint: "alice.pds.test"
        },
        change
      )

    post("/oauth/par",
      body: body,
      context: context,
      headers: %{"dpop" => dpop(key, "POST", url("/oauth/par"), %{"nonce" => nonce()})}
    )
  end

  defp token(key, body, claims \\ %{}),
    do:
      post("/oauth/token",
        body: URI.encode_query(body),
        headers: %{
          "dpop" => dpop(key, "POST", url("/oauth/token"), Map.merge(%{"nonce" => nonce()}, claims))
        }
      )

  defp sign_in(account, key, change \\ %{}) do
    %{"request_uri" => uri} = par(key, change).json
    id = String.replace_prefix(uri, "urn:ietf:params:oauth:request_uri:", "")

    form =
      URI.encode_query(%{
        request: id,
        identifier: account.handle,
        password: "password-alice",
        action: "allow"
      })

    location = post("/oauth/authorize", body: form).headers["location"]
    %{"code" => code} = location |> URI.parse() |> then(&URI.decode_query(&1.query || &1.fragment))
    {code, location, id}
  end

  defp write(key, access, body, claims \\ %{}, name \\ "createRecord") do
    path = "/xrpc/com.atproto.repo." <> name

    proof =
      dpop(key, "POST", url(path), Map.merge(%{"nonce" => nonce(), "ath" => ath(access)}, claims))

    post(path, body: body, headers: %{"authorization" => "DPoP " <> access, "dpop" => proof})
  end

  test "the metadata documents name this server" do
    resource = get("/.well-known/oauth-protected-resource").json
    assert resource["authorization_servers"] == ["https://pds.test"]
    server = get("/.well-known/oauth-authorization-server").json
    assert server["issuer"] == "https://pds.test"
    assert server["pushed_authorization_request_endpoint"] == "https://pds.test/oauth/par"

    assert server["require_pushed_authorization_requests"] and
             server["client_id_metadata_document_supported"]

    assert "atproto" in server["scopes_supported"]
    assert server["dpop_signing_alg_values_supported"] == ["ES256"]
    assert get("/oauth/jwks").json == %{"keys" => []}
  end

  test "a full sign-in gives tokens that can write the permitted records only" do
    alice = account("alice")
    key = Keys.generate(:p256)

    pushed = par(key)
    assert pushed.status == 201

    assert %{"request_uri" => "urn:ietf:params:oauth:request_uri:" <> id, "expires_in" => 300} =
             pushed.json

    page =
      get("/oauth/authorize",
        query: [client_id: @client_id, request_uri: pushed.json["request_uri"]]
      )

    assert page.status == 200
    assert page.body =~ "Kennerspiel &lt;test&gt;"
    assert page.body =~ ~s(value="alice.pds.test")
    assert page.headers["x-frame-options"] == "DENY"

    assert get("/oauth/authorize",
             query: [
               client_id: "https://other.test/c.json",
               request_uri: pushed.json["request_uri"]
             ]
           ).status == 400

    wrong =
      post("/oauth/authorize",
        body:
          URI.encode_query(%{
            request: id,
            identifier: alice.handle,
            password: "nope",
            action: "allow"
          })
      )

    assert wrong.status == 401
    assert wrong.body =~ "not correct"

    allowed =
      post("/oauth/authorize",
        body:
          URI.encode_query(%{
            request: id,
            identifier: alice.handle,
            password: "password-alice",
            action: "allow"
          })
      )

    assert allowed.status == 303

    assert %URI{host: "kennerspiel.test", path: "/at/callback", query: query} =
             URI.parse(allowed.headers["location"])

    assert %{"code" => code, "state" => "state-1", "iss" => "https://pds.test"} =
             URI.decode_query(query)

    # A request works one time.
    assert post("/oauth/authorize",
             body:
               URI.encode_query(%{
                 request: id,
                 identifier: alice.handle,
                 password: "password-alice",
                 action: "allow"
               })
           ).status == 400

    grant = %{
      grant_type: "authorization_code",
      code: code,
      code_verifier: verifier(),
      client_id: @client_id,
      redirect_uri: @redirect
    }

    issued = token(key, grant)
    assert issued.status == 200

    assert %{
             "access_token" => access,
             "refresh_token" => refresh,
             "token_type" => "DPoP",
             "sub" => sub,
             "scope" => @scope,
             "expires_in" => 3600
           } = issued.json

    assert sub == alice.did
    assert issued.headers["cache-control"] == "no-store"
    assert claims(access)["cnf"] == %{"jkt" => Pds.Jwt.thumbprint(Keys.jwk(key))}
    # A code works one time.
    assert token(key, grant).json["error"] == "invalid_grant"

    made =
      write(key, access, %{
        repo: alice.did,
        collection: @game,
        record: %{command: "CONFIG 2 france long"}
      })

    assert made.status == 200

    assert write(key, access, %{repo: alice.did, collection: @move, record: %{command: "SEAT R"}}).status ==
             200

    assert write(key, access, %{repo: alice.did, collection: "com.other.thing", record: %{}}).json[
             "error"
           ] == "InsufficientScope"

    rkey = made.json["uri"] |> String.split("/") |> List.last()

    assert write(
             key,
             access,
             %{repo: alice.did, collection: @game, rkey: rkey},
             %{},
             "deleteRecord"
           ).json["error"] == "InsufficientScope"

    assert write(
             key,
             access,
             %{repo: alice.did, collection: @game, rkey: rkey, record: %{command: "x"}},
             %{},
             "putRecord"
           ).json["error"] == "InsufficientScope"

    # The token is good only with the key of the client and a proof for this request.
    other = Keys.generate(:p256)
    body = %{repo: alice.did, collection: @move, record: %{command: "x"}}
    assert write(other, access, body).status == 401
    assert write(key, access, body, %{"ath" => ath("other")}).status == 401
    assert write(key, access, body, %{"htm" => "GET"}).status == 401

    assert write(key, access, body, %{"htu" => url("/xrpc/com.atproto.repo.putRecord")}).status ==
             401

    assert write(key, access, body, %{"iat" => 1}).status == 401

    assert post("/xrpc/com.atproto.repo.createRecord", body: body, headers: bearer(access)).status ==
             401

    stale = write(key, access, body, %{"nonce" => "old"})
    assert stale.status == 401
    assert stale.json["error"] == "use_dpop_nonce"
    assert stale.headers["www-authenticate"] =~ "use_dpop_nonce"
    assert write(key, access, body, %{"nonce" => stale.headers["dpop-nonce"]}).status == 200

    # A refresh replaces the refresh token and keeps the scope.
    again =
      token(key, %{grant_type: "refresh_token", refresh_token: refresh, client_id: @client_id})

    assert again.status == 200
    assert again.json["scope"] == @scope

    assert token(key, %{grant_type: "refresh_token", refresh_token: refresh, client_id: @client_id}).json[
             "error"
           ] == "invalid_grant"

    assert token(other, %{
             grant_type: "refresh_token",
             refresh_token: again.json["refresh_token"],
             client_id: @client_id
           }).json["error"] == "invalid_grant"

    assert write(key, again.json["access_token"], body).status == 200

    assert post("/oauth/revoke", body: URI.encode_query(%{token: again.json["refresh_token"]})).status ==
             200

    assert token(key, %{
             grant_type: "refresh_token",
             refresh_token: again.json["refresh_token"],
             client_id: @client_id
           }).json["error"] == "invalid_grant"

    wait(3700)
    assert write(key, again.json["access_token"], body).status == 401
  end

  test "the token endpoint asks for a nonce, then checks PKCE, the client and the key" do
    alice = account("alice")
    key = Keys.generate(:p256)
    {code, _, _} = sign_in(alice, key)

    grant = %{
      grant_type: "authorization_code",
      code: code,
      code_verifier: verifier(),
      client_id: @client_id,
      redirect_uri: @redirect
    }

    first =
      post("/oauth/token",
        body: URI.encode_query(grant),
        headers: %{"dpop" => dpop(key, "POST", url("/oauth/token"))}
      )

    assert {first.status, first.json["error"]} == {400, "use_dpop_nonce"}
    assert first.headers["dpop-nonce"] == nonce()
    assert post("/oauth/token", body: URI.encode_query(grant)).json["error"] == "invalid_dpop_proof"

    assert token(key, %{grant | code_verifier: "wrong"}).json["error"] == "invalid_grant"
    assert token(Keys.generate(:p256), grant).json["error"] == "invalid_grant"

    assert token(key, %{grant | client_id: "https://other.test/c.json"}).json["error"] ==
             "invalid_grant"

    assert token(key, %{grant | redirect_uri: "https://kennerspiel.test/other"}).json["error"] ==
             "invalid_grant"

    assert token(key, %{grant | grant_type: "password"}).json["error"] == "unsupported_grant_type"
    assert token(key, grant).status == 200

    {late, _, _} = sign_in(alice, key)
    wait(120)
    assert token(key, %{grant | code: late}).json["error"] == "invalid_grant"
  end

  test "a request can ask for the answer in the fragment, and the person can refuse" do
    alice = account("alice")
    key = Keys.generate(:p256)
    {_, location, _} = sign_in(alice, key, %{response_mode: "fragment"})
    assert %URI{query: nil, fragment: fragment} = URI.parse(location)
    assert %{"code" => _, "iss" => "https://pds.test"} = URI.decode_query(fragment)

    %{"request_uri" => "urn:ietf:params:oauth:request_uri:" <> id} = par(key).json
    refused = post("/oauth/authorize", body: URI.encode_query(%{request: id, action: "deny"}))
    assert refused.status == 303

    assert %{"error" => "access_denied", "state" => "state-1"} =
             refused.headers["location"] |> URI.parse() |> Map.fetch!(:query) |> URI.decode_query()

    %{"request_uri" => "urn:ietf:params:oauth:request_uri:" <> old} = par(key).json
    wait(400)

    assert post("/oauth/authorize",
             body:
               URI.encode_query(%{
                 request: old,
                 identifier: alice.handle,
                 password: "password-alice",
                 action: "allow"
               })
           ).status == 400
  end

  test "a pushed request must agree with the client metadata" do
    key = Keys.generate(:p256)
    error = fn change -> par(key, change).json end
    assert error.(%{redirect_uri: "https://evil.test/cb"})["error"] == "invalid_request"
    assert error.(%{scope: "atproto transition:generic"})["error_description"] =~ "scope"
    assert error.(%{scope: "repo:#{@game}?action=create"})["error_description"] =~ "atproto"
    assert error.(%{code_challenge_method: "plain"})["error"] == "invalid_request"
    assert error.(%{response_type: "token"})["error"] == "invalid_request"
    assert error.(%{response_mode: "form_post"})["error"] == "invalid_request"

    metadata = fn change -> par(key, %{}, web(Map.merge(@metadata, change))).json end
    assert metadata.(%{"client_id" => "https://other.test/c.json"})["error"] == "invalid_client"
    assert metadata.(%{"dpop_bound_access_tokens" => false})["error"] == "invalid_client"

    assert metadata.(%{"token_endpoint_auth_method" => "private_key_jwt"})["error_description"] =~
             "public clients"

    assert metadata.(%{"redirect_uris" => []})["error"] == "invalid_client"
    assert par(key, %{}, %{get: fn _ -> {:ok, 404, ""} end}).json["error"] == "invalid_client"

    assert par(key, %{client_id: "http://kennerspiel.test/c.json"}).json["error"] ==
             "invalid_client"

    assert post("/oauth/par", body: %{client_id: @client_id}).json["error"] == "invalid_dpop_proof"
  end

  test "a native app can use the redirect scheme of its metadata" do
    alice = account("alice")
    key = Keys.generate(:p256)

    native =
      Map.merge(@metadata, %{
        "application_type" => "native",
        "redirect_uris" => ["test.kennerspiel:/oauth"]
      })

    pushed = par(key, %{redirect_uri: "test.kennerspiel:/oauth"}, web(native))
    assert %{"request_uri" => "urn:ietf:params:oauth:request_uri:" <> id} = pushed.json

    done =
      post("/oauth/authorize",
        body:
          URI.encode_query(%{
            request: id,
            identifier: alice.handle,
            password: "password-alice",
            action: "allow"
          })
      )

    assert done.headers["location"] =~ ~r/^test\.kennerspiel:\/oauth\?code=/
  end

  test "a loopback client needs no metadata document" do
    none = fn _ -> raise "no network call" end

    assert {:ok, %{loopback: true, scope: ["atproto"]} = client} =
             Client.resolve("http://localhost", none)

    assert Client.redirect?(client, "http://127.0.0.1:53124/")
    refute Client.redirect?(client, "http://127.0.0.1:53124/other")
    refute Client.redirect?(client, "https://evil.test/")

    id =
      "http://localhost?" <>
        URI.encode_query(%{redirect_uri: "http://127.0.0.1/at/callback", scope: @scope})

    assert {:ok, client} = Client.resolve(id, none)
    assert Client.redirect?(client, "http://127.0.0.1:3000/at/callback")
    assert client.scope == String.split(@scope)
    assert {:error, _} = Client.resolve("http://localhost/path", none)

    assert {:error, _} =
             Client.resolve("http://localhost?redirect_uri=https%3A%2F%2Fevil.test%2F", none)

    assert {:error, _} = Client.resolve("http://localhost.evil.test", none)
  end

  test "a scope permits writes by collection and action" do
    assert Auth.permits?(:full, :delete, @game)
    assert Auth.permits?(["atproto", "transition:generic"], :delete, @game)
    assert Auth.permits?(["atproto", "repo:*"], :update, @game)
    assert Auth.permits?(["atproto", "repo:#{@game}"], :delete, @game)
    assert Auth.permits?(["atproto", "repo:#{@game}?action=create&action=update"], :update, @game)

    assert Auth.permits?(
             ["atproto", "repo?collection=#{@game}&collection=#{@move}&action=create"],
             :create,
             @move
           )

    refute Auth.permits?(["atproto", "repo:#{@game}?action=create"], :update, @game)
    refute Auth.permits?(["atproto", "repo:#{@game}"], :create, @move)
    refute Auth.permits?(["repo:*"], :create, @game)
    refute Auth.permits?(["atproto", "rpc:*", "blob:*/*"], :create, @game)
  end

  test "a nonce is good for its window and the window after it" do
    secret = "secret"
    key = Keys.generate(:p256)

    proof = fn seconds, nonce ->
      dpop(key, "POST", "https://PDS.test/oauth/par?x=1", %{"iat" => seconds, "nonce" => nonce})
    end

    check = fn proof, seconds ->
      Dpop.verify(proof, %{
        method: "POST",
        url: "https://pds.test/oauth/par",
        seconds: seconds,
        secret: secret
      })
    end

    nonce = Dpop.nonce(secret, 1000)
    assert {:ok, _} = check.(proof.(1000, nonce), 1000)
    assert {:ok, _} = check.(proof.(1400, nonce), 1400)
    assert check.(proof.(1900, nonce), 1900) == {:error, :use_dpop_nonce}
    assert check.(proof.(1000, nil), 1000) == {:error, :use_dpop_nonce}
    assert check.("a.b.c", 1000) == {:error, :invalid_dpop_proof}
    assert check.(nil, 1000) == {:error, :invalid_dpop_proof}
    [h, c, _] = String.split(proof.(1000, nonce), ".")
    assert check.(h <> "." <> c <> "." <> b64(<<0::512>>), 1000) == {:error, :invalid_dpop_proof}
  end
end

defmodule Pds.OAuthLimitTest do
  use Pds.ApiCase
  alias Pds.{Keys, Store}

  test "old sign-in requests go away, and their number has a limit" do
    key = Keys.generate(:p256)
    nonce = get("/xrpc/_health").headers["dpop-nonce"]

    push = fn ->
      body = %{
        client_id: "http://localhost",
        redirect_uri: "http://127.0.0.1/",
        response_type: "code",
        code_challenge: "c",
        code_challenge_method: "S256",
        state: "s",
        scope: "atproto"
      }

      post("/oauth/par",
        body: body,
        headers: %{"dpop" => dpop(key, "POST", "https://pds.test/oauth/par", %{"nonce" => nonce})}
      )
    end

    assert push.().status == 201

    full =
      Enum.reduce(1..500, Store.state().requests, fn n, map ->
        Map.put(map, "r#{n}", %{exp: div(Process.get(:clock), 1_000_000) + 100})
      end)

    :ok =
      Store.transact(fn _, _ ->
        {:ok, %{events: Enum.map(full, fn {id, request} -> {:request, id, request} end)}}
      end)

    assert push.().json["error"] == "temporarily_unavailable"

    wait(240)
    nonce = get("/xrpc/_health").headers["dpop-nonce"]

    push = fn ->
      post("/oauth/par",
        body: %{
          client_id: "http://localhost",
          redirect_uri: "http://127.0.0.1/",
          response_type: "code",
          code_challenge: "c",
          code_challenge_method: "S256",
          state: "s",
          scope: "atproto"
        },
        headers: %{"dpop" => dpop(key, "POST", "https://pds.test/oauth/par", %{"nonce" => nonce})}
      )
    end

    assert push.().status == 201
    assert map_size(Store.state().requests) == 2
  end
end
