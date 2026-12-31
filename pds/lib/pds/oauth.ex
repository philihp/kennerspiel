defmodule Pds.OAuth do
  @moduledoc """
  The OAuth authorization server of atproto: PAR, PKCE and DPoP, for public clients.

  The sequence of a sign-in:

    1. `POST /oauth/par`: the client sends its request and gets a `request_uri`.
    2. `GET /oauth/authorize`: the browser shows the sign-in page.
    3. `POST /oauth/authorize`: the person gives the password; the browser goes back to the
       client with a code.
    4. `POST /oauth/token`: the client changes the code into tokens.

  Requests and codes live for minutes and only in memory.
  """
  import Pds.Reply
  alias Pds.{Accounts, Api, Dpop, Sessions, State, Store}
  alias Pds.OAuth.Client

  @request_life 300
  @code_life 60
  @max_requests 500
  @prefix "urn:ietf:params:oauth:request_uri:"

  def resource_metadata(config) do
    %{
      "resource" => config.public_url,
      "authorization_servers" => [config.public_url],
      "scopes_supported" => [],
      "bearer_methods_supported" => ["header"],
      "resource_documentation" => "https://atproto.com"
    }
  end

  def server_metadata(%{public_url: url}) do
    %{
      "issuer" => url,
      "authorization_endpoint" => url <> "/oauth/authorize",
      "token_endpoint" => url <> "/oauth/token",
      "pushed_authorization_request_endpoint" => url <> "/oauth/par",
      "revocation_endpoint" => url <> "/oauth/revoke",
      "jwks_uri" => url <> "/oauth/jwks",
      "require_pushed_authorization_requests" => true,
      "client_id_metadata_document_supported" => true,
      "authorization_response_iss_parameter_supported" => true,
      "scopes_supported" => ["atproto", "transition:generic"],
      "subject_types_supported" => ["public"],
      "response_types_supported" => ["code"],
      "response_modes_supported" => ["query", "fragment"],
      "grant_types_supported" => ["authorization_code", "refresh_token"],
      "code_challenge_methods_supported" => ["S256"],
      "token_endpoint_auth_methods_supported" => ["none"],
      "dpop_signing_alg_values_supported" => ["ES256"],
      "protected_resources" => [url]
    }
  end

  defp oauth_error(status, name, description),
    do:
      json(status, %{"error" => name, "error_description" => description}, [
        {"cache-control", "no-store"}
      ])

  defp seconds(context), do: div(context.now, 1_000_000)
  defp token(context), do: Base.url_encode64(context.rand.(24), padding: false)

  # The DPoP proof of a request to this server. Returns the thumbprint of the client key.
  defp proof(request, context) do
    expect = %{
      method: request.method,
      url: context.config.public_url <> request.path,
      seconds: seconds(context),
      secret: context.secret
    }

    case request.headers |> Map.get("dpop") |> Dpop.verify(expect) do
      {:ok, jkt} ->
        {:ok, jkt}

      {:error, :use_dpop_nonce} ->
        {:reply, oauth_error(400, "use_dpop_nonce", "Send the request again with the DPoP nonce.")}

      {:error, _} ->
        {:reply, oauth_error(400, "invalid_dpop_proof", "The DPoP proof is absent or not correct.")}
    end
  end

  defp input(request) do
    case Api.body(request) do
      {:ok, input} -> {:ok, input}
      _ -> {:reply, oauth_error(400, "invalid_request", "The request body is not correct.")}
    end
  end

  # ---- routes -----------------------------------------------------------------------------

  def call("GET", "jwks", _request, _state, _context), do: json(200, %{"keys" => []})

  def call("POST", "par", request, _state, context) do
    with {:ok, input} <- input(request),
         {:ok, jkt} <- proof(request, context),
         {:ok, client} <- client(input["client_id"], context),
         {:ok, grant} <- check_request(input, client) do
      id = token(context)
      now = seconds(context)
      request = Map.merge(grant, %{client: client, jkt: jkt, exp: now + @request_life})

      Store.transact(fn state, _load ->
        # Requests and codes that are too old go away with each new request.
        old =
          for {kind, map} <- [request: state.requests, code: state.codes],
              {key, %{exp: exp}} <- map,
              exp <= now,
              do: {kind, key, nil}

        if map_size(state.requests) - length(old) < @max_requests do
          reply = %{"request_uri" => @prefix <> id, "expires_in" => @request_life}

          {json(201, reply, [{"cache-control", "no-store"}]),
           %{events: [{:request, id, request} | old]}}
        else
          description = "Too many sign-ins are in progress. Try again in some minutes."
          {oauth_error(400, "temporarily_unavailable", description), %{events: old}}
        end
      end)
    else
      {:reply, reply} -> reply
      {:error, description} -> oauth_error(400, "invalid_request", description)
    end
  end

  def call("GET", "authorize", request, state, context) do
    query = Map.new(request.query)

    case pending(state, query["request_uri"], query["client_id"], context) do
      {:ok, id, grant} ->
        html(200, page(id, grant, nil))

      :error ->
        html(
          400,
          problem("This sign-in request is not valid now. Go back to the app and start again.")
        )
    end
  end

  def call("POST", "authorize", request, state, context) do
    with {:ok, %{"request" => id} = form} <- Api.body(request),
         {:ok, ^id, grant} <- pending(state, @prefix <> id, nil, context) do
      account = State.account(state, String.trim(form["identifier"] || ""))

      cond do
        form["action"] == "deny" ->
          :ok = Store.transact(fn _, _ -> {:ok, %{events: [{:request, id, nil}]}} end)

          redirect(
            back(
              grant,
              [
                {"error", "access_denied"},
                {"error_description", "The person did not permit the access."}
              ],
              context
            )
          )

        Accounts.password?(account, form["password"]) ->
          code = token(context)

          issued =
            grant |> Map.put(:did, account.did) |> Map.put(:exp, seconds(context) + @code_life)

          :ok =
            Store.transact(fn _, _ ->
              {:ok, %{events: [{:request, id, nil}, {:code, code, issued}]}}
            end)

          redirect(back(grant, [{"code", code}], context))

        true ->
          html(401, page(id, grant, "The handle or the password is not correct."))
      end
    else
      _ ->
        html(
          400,
          problem("This sign-in request is not valid now. Go back to the app and start again.")
        )
    end
  end

  def call("POST", "token", request, _state, context) do
    with {:ok, input} <- input(request), {:ok, jkt} <- proof(request, context) do
      Store.transact(fn state, _load -> grant(input["grant_type"], input, jkt, state, context) end)
    else
      {:reply, reply} -> reply
    end
  end

  def call("POST", "revoke", request, _state, context) do
    with {:ok, %{"token" => token}} <- Api.body(request) do
      Store.transact(fn state, _load ->
        case Sessions.find(state, token, seconds(context)) do
          {:ok, id, _} -> {json(200, %{}), %{events: [{:session, id, nil}]}}
          :error -> {json(200, %{}), %{}}
        end
      end)
    else
      _ -> json(200, %{})
    end
  end

  def call(_method, _name, _request, _state, _context),
    do: error(404, "NotFound", "This server has no such route.")

  # ---- steps ------------------------------------------------------------------------------

  defp client(id, context) do
    case Client.resolve(id, context.get) do
      {:ok, client} -> {:ok, client}
      {:error, description} -> {:reply, oauth_error(400, "invalid_client", description)}
    end
  end

  defp check_request(input, client) do
    scope = input |> Map.get("scope", "") |> to_string() |> String.split()
    mode = Map.get(input, "response_mode", "query")

    cond do
      input["response_type"] != "code" ->
        {:error, "response_type must be code"}

      input["code_challenge_method"] != "S256" ->
        {:error, "code_challenge_method must be S256"}

      not is_binary(input["code_challenge"]) ->
        {:error, "code_challenge is necessary"}

      not is_binary(input["state"]) ->
        {:error, "state is necessary"}

      not Client.redirect?(client, input["redirect_uri"]) ->
        {:error, "redirect_uri is not in the client metadata"}

      "atproto" not in scope ->
        {:error, "the scope must contain atproto"}

      not Enum.all?(scope, &(&1 in client.scope)) ->
        {:error, "the scope is not in the client metadata"}

      mode not in ["query", "fragment"] ->
        {:error, "response_mode must be query or fragment"}

      true ->
        {:ok,
         %{
           redirect_uri: input["redirect_uri"],
           scope: Enum.join(scope, " "),
           state: input["state"],
           challenge: input["code_challenge"],
           mode: mode,
           hint: input["login_hint"]
         }}
    end
  end

  defp pending(state, @prefix <> id, client_id, context) do
    case Map.get(state.requests, id) do
      %{exp: exp, client: client} = grant when exp > div(context.now, 1_000_000) ->
        if client_id in [nil, client.id], do: {:ok, id, grant}, else: :error

      _ ->
        :error
    end
  end

  defp pending(_, _, _, _), do: :error

  # The URL that sends the browser back to the client.
  defp back(grant, pairs, context) do
    query = URI.encode_query(pairs ++ [{"state", grant.state}, {"iss", context.config.public_url}])

    grant.redirect_uri <>
      if(grant.mode == "fragment", do: "#", else: separator(grant.redirect_uri)) <> query
  end

  defp separator(uri), do: if(String.contains?(uri, "?"), do: "&", else: "?")

  defp grant("authorization_code", input, jkt, state, context) do
    code = input["code"]

    challenge =
      :sha256
      |> :crypto.hash(to_string(input["code_verifier"]))
      |> Base.url_encode64(padding: false)

    case is_binary(code) && Map.get(state.codes, code) do
      %{exp: exp, client: client, jkt: ^jkt, challenge: ^challenge, redirect_uri: redirect} = issued ->
        cond do
          exp <= seconds(context) ->
            {invalid_grant("The code is too old."), %{events: [{:code, code, nil}]}}

          input["client_id"] != client.id ->
            {invalid_grant("The code is for a different client."), %{}}

          input["redirect_uri"] != redirect ->
            {invalid_grant("The redirect_uri is different."), %{}}

          true ->
            tokens(
              %{did: issued.did, client_id: client.id, scope: issued.scope, jkt: jkt},
              [{:code, code, nil}],
              context
            )
        end

      _ ->
        {invalid_grant("The code, the code_verifier or the DPoP key is not correct."), %{}}
    end
  end

  defp grant("refresh_token", input, jkt, state, context) do
    client_id = input["client_id"]

    case Sessions.find(state, input["refresh_token"], seconds(context)) do
      {:ok, id, %{kind: :oauth, jkt: ^jkt, client_id: ^client_id} = session} ->
        tokens(session, [{:session, id, nil}], context)

      _ ->
        {invalid_grant("The refresh token is not valid for this client and key."), %{}}
    end
  end

  defp grant(_, _input, _jkt, _state, _context),
    do:
      {oauth_error(
         400,
         "unsupported_grant_type",
         "grant_type must be authorization_code or refresh_token"
       ), %{}}

  defp tokens(grant, events, context) do
    {tokens, session} = Sessions.oauth(grant, context)
    {json(200, tokens, [{"cache-control", "no-store"}]), %{events: events ++ session}}
  end

  defp invalid_grant(description), do: oauth_error(400, "invalid_grant", description)

  # ---- pages ------------------------------------------------------------------------------

  defp escape(text) do
    text
    |> to_string()
    |> String.replace("&", "&amp;")
    |> String.replace("<", "&lt;")
    |> String.replace(">", "&gt;")
    |> String.replace("\"", "&quot;")
    |> String.replace("'", "&#39;")
  end

  defp layout(body) do
    """
    <!doctype html>
    <html lang="en">
    <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Sign in</title>
    <style>
    body { font: 16px/1.5 system-ui, sans-serif; max-width: 26rem; margin: 3rem auto; padding: 0 1rem; color: #222; }
    label { display: block; margin-top: 1rem; }
    input { width: 100%; box-sizing: border-box; font: inherit; padding: .5rem; margin-top: .25rem; }
    button { font: inherit; padding: .5rem 1rem; margin: 1.5rem .5rem 0 0; }
    .client { word-break: break-all; }
    .error { color: #a00; }
    ul { padding-left: 1.25rem; }
    </style>
    </head>
    <body>
    #{body}
    </body>
    </html>
    """
  end

  defp problem(message), do: layout("<h1>Sign in</h1>\n<p class=\"error\">#{escape(message)}</p>")

  defp page(id, %{client: client, scope: scope, hint: hint}, message) do
    layout("""
    <h1>Sign in</h1>
    <p><strong>#{escape(client.name)}</strong> asks for access to your account.</p>
    <p class="client">Client: #{escape(client.id)}</p>
    <p>It asks for these permissions:</p>
    <ul>#{scope |> String.split() |> Enum.map_join(&"<li><code>#{escape(&1)}</code></li>")}</ul>
    #{if message, do: "<p class=\"error\">#{escape(message)}</p>", else: ""}
    <form method="post" action="/oauth/authorize">
    <input type="hidden" name="request" value="#{escape(id)}">
    <label>Handle <input name="identifier" value="#{escape(hint || "")}" autocomplete="username" autocapitalize="none" required></label>
    <label>Password <input name="password" type="password" autocomplete="current-password" required></label>
    <button name="action" value="allow">Sign in and permit</button>
    <button name="action" value="deny" formnovalidate>Do not permit</button>
    </form>
    """)
  end
end
