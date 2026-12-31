defmodule Pds.Api do
  @moduledoc """
  All HTTP routes, as one function from a request to a response.

  A request is `%{method, path, query, headers, body, host}`: `query` is a list of pairs,
  `headers` has names in lower case, and `host` has no port. The context has `:config`,
  `:now` (microseconds), `:rand`, `:get` and `:post`, thus a test can give a fixed clock.
  """
  import Pds.Reply

  alias Pds.{
    Accounts,
    Auth,
    Car,
    Cid,
    Did,
    Dpop,
    Json,
    Keys,
    Mst,
    OAuth,
    Records,
    Repo,
    Sessions,
    State,
    Store,
    Tid
  }

  @cors [
    {"access-control-allow-origin", "*"},
    {"access-control-allow-methods", "GET, POST, OPTIONS"},
    {"access-control-allow-headers",
     "authorization, content-type, dpop, atproto-accept-labelers, atproto-proxy"},
    {"access-control-expose-headers", "dpop-nonce, www-authenticate"},
    {"access-control-max-age", "86400"}
  ]

  @spec call(map, map) :: map
  def call(%{method: "OPTIONS"}, _context), do: %{status: 204, headers: @cors, body: ""}

  def call(request, context) do
    state = Store.state()
    context = Map.put(context, :secret, state.secret)
    nonce = Dpop.nonce(state.secret, div(context.now, 1_000_000))

    request.method
    |> route(request.path, request, state, context)
    |> Map.update(:headers, [], &(&1 ++ [{"dpop-nonce", nonce} | @cors]))
  end

  # ---- parameters -------------------------------------------------------------------------

  defp param(request, name), do: request.query |> List.keyfind(name, 0, {name, nil}) |> elem(1)

  defp required(request, names) do
    values = Enum.map(names, &param(request, &1))
    if Enum.all?(values, &is_binary/1), do: {:ok, values}, else: {:error, :param}
  end

  @doc "The body of a request as a map: JSON or a form."
  def body(%{headers: headers, body: body}) do
    case headers |> Map.get("content-type", "") |> String.split(";") |> hd() |> String.trim() do
      "application/x-www-form-urlencoded" ->
        {:ok, URI.decode_query(body)}

      _ ->
        with {:ok, %{} = map} <- Json.decode(body), do: {:ok, map}, else: (_ -> {:error, :bad_body})
    end
  end

  defp account(state, repo) when is_binary(repo) do
    case State.account(state, repo) do
      nil -> {:error, :no_repo}
      account -> {:ok, account}
    end
  end

  defp account(_state, _repo), do: {:error, :param}

  # The repository of a write must be the repository of the token.
  defp own(state, %{did: did}, repo) do
    with {:ok, account} <- account(state, repo) do
      if account.did == did, do: {:ok, did}, else: {:error, :forbidden}
    end
  end

  defp permitted(%{scope: scope}, writes) do
    if Enum.all?(writes, &Auth.permits?(scope, elem(&1, 0), elem(&1, 1))),
      do: :ok,
      else: {:error, :scope}
  end

  # A client can ask for a check against a lexicon. This server has no lexicons.
  defp unchecked(%{"validate" => true}), do: {:error, :validate}
  defp unchecked(_), do: :ok

  defp commit_view(%{head: head}), do: %{"cid" => Cid.encode(head.commit), "rev" => head.rev}

  # ---- routes -----------------------------------------------------------------------------

  defp route("GET", "/", _request, _state, %{config: config}),
    do:
      text(
        200,
        "This is an atproto personal data server (PDS) at #{config.hostname}.\nIts routes are below /xrpc/.\n"
      )

  defp route("GET", "/robots.txt", _request, _state, _context),
    do: text(200, "User-agent: *\nAllow: /\n")

  defp route("GET", "/.well-known/atproto-did", request, state, _context) do
    case State.account(state, request.host) do
      nil -> text(404, "No account has this handle.\n")
      account -> text(200, account.did)
    end
  end

  defp route("GET", "/.well-known/did.json", request, state, %{config: config}) do
    case {State.account(state, Did.web(request.host)), request.host == config.hostname} do
      {%{} = account, _} -> json(200, Did.document(account, config.public_url))
      {nil, true} -> json(200, Did.server_document(config.hostname, config.public_url))
      _ -> error(404, "NotFound", "No DID has this host name.")
    end
  end

  defp route("GET", "/.well-known/oauth-protected-resource", _request, _state, %{config: config}),
    do: json(200, OAuth.resource_metadata(config))

  defp route("GET", "/.well-known/oauth-authorization-server", _request, _state, %{config: config}),
    do: json(200, OAuth.server_metadata(config))

  defp route(method, "/oauth/" <> name, request, state, context),
    do: OAuth.call(method, name, request, state, context)

  defp route(method, "/xrpc/" <> name, request, state, context),
    do: xrpc(method, name, request, state, context)

  defp route(_method, _path, _request, _state, _context),
    do: error(404, "NotFound", "This server has no such route.")

  # ---- com.atproto.server -----------------------------------------------------------------

  defp xrpc("GET", "_health", _request, _state, _context),
    do: json(200, %{"version" => to_string(Application.spec(:pds, :vsn) || "dev")})

  defp xrpc("GET", "com.atproto.server.describeServer", _request, _state, %{config: config}) do
    json(200, %{
      "did" => Did.web(config.hostname),
      "availableUserDomains" => ["." <> config.hostname],
      "inviteCodeRequired" => true,
      "links" => %{},
      "contact" => %{}
    })
  end

  defp xrpc(
         "POST",
         "com.atproto.server.createAccount",
         request,
         _state,
         %{config: config} = context
       ) do
    with {:ok, input} <- body(request),
         :ok <- invited(config.invite_code, input["inviteCode"]),
         {:ok, account} <- create_account(input["handle"], input["password"], context),
         {tokens, events} = Sessions.legacy(account.did, context),
         :ok <- Store.transact(fn _, _ -> {:ok, %{events: events}} end) do
      json(200, Map.merge(tokens, %{"handle" => account.handle, "did" => account.did}))
    else
      {:error, :invite} ->
        error(400, "InvalidInviteCode", "The invite code is not correct.")

      {:error, :handle} ->
        error(400, "InvalidHandle", "The handle must be a name below #{config.hostname}.")

      {:error, :password} ->
        error(400, "InvalidPassword", "The password must have 8 characters or more.")

      {:error, :handle_taken} ->
        error(400, "HandleNotAvailable", "An account has this handle.")

      {:error, :did_taken} ->
        error(400, "HandleNotAvailable", "An account has this DID.")

      {:error, :plc} ->
        error(502, "UpstreamFailure", "The PLC directory did not accept the new DID.")

      other ->
        failure(other)
    end
  end

  defp xrpc("POST", "com.atproto.server.createSession", request, state, context) do
    with {:ok, %{"identifier" => identifier, "password" => password}} when is_binary(identifier) <-
           body(request),
         %{} = account <- State.account(state, identifier),
         true <- Accounts.password?(account, password),
         {tokens, events} = Sessions.legacy(account.did, context),
         :ok <- Store.transact(fn _, _ -> {:ok, %{events: events}} end) do
      json(
        200,
        Map.merge(tokens, %{"handle" => account.handle, "did" => account.did, "active" => true})
      )
    else
      {:error, :bad_body} -> failure({:error, :bad_body})
      {:ok, _} -> failure({:error, :bad_body})
      _ -> error(401, "AuthenticationRequired", "The identifier or the password is not correct.")
    end
  end

  defp xrpc("GET", "com.atproto.server.getSession", request, state, context) do
    with {:ok, %{did: did}} <- Auth.authenticate(request, context),
         %{} = account <- State.account(state, did) do
      json(200, %{"handle" => account.handle, "did" => did, "active" => true})
    else
      nil -> failure({:error, :bad_token})
      other -> failure(other)
    end
  end

  defp xrpc("POST", "com.atproto.server.refreshSession", request, _state, context) do
    seconds = div(context.now, 1_000_000)

    Store.transact(fn state, _load ->
      with "Bearer " <> token <- Map.get(request.headers, "authorization"),
           {:ok, id, %{kind: :legacy, did: did}} <- Sessions.find(state, token, seconds),
           %{} = account <- State.account(state, did) do
        {tokens, events} = Sessions.legacy(did, context)

        reply =
          json(
            200,
            Map.merge(tokens, %{"handle" => account.handle, "did" => did, "active" => true})
          )

        {reply, %{events: [{:session, id, nil} | events]}}
      else
        _ -> {error(400, "ExpiredToken", "The refresh token is not valid now."), %{}}
      end
    end)
  end

  defp xrpc("POST", "com.atproto.server.deleteSession", request, _state, context) do
    seconds = div(context.now, 1_000_000)

    Store.transact(fn state, _load ->
      with "Bearer " <> token <- Map.get(request.headers, "authorization"),
           {:ok, id, _session} <- Sessions.find(state, token, seconds) do
        {json(200, %{}), %{events: [{:session, id, nil}]}}
      else
        _ -> {json(200, %{}), %{}}
      end
    end)
  end

  # ---- com.atproto.repo -------------------------------------------------------------------

  defp xrpc("POST", "com.atproto.repo.createRecord", request, state, context) do
    with {:ok, grant} <- Auth.authenticate(request, context),
         {:ok, input} <- body(request),
         {:ok, did} <- own(state, grant, input["repo"]),
         :ok <- unchecked(input),
         rkey = input["rkey"] || Tid.encode(context.now),
         {:ok, write} <- Records.prepare(:create, input["collection"], rkey, input["record"]),
         :ok <- permitted(grant, [write]),
         {:ok, result} <-
           Store.transact(&Records.write(&1, &2, did, [write], context.now, input["swapCommit"])) do
      json(200, result |> written(did) |> hd() |> Map.put("commit", commit_view(result)))
    else
      other -> failure(other)
    end
  end

  defp xrpc("POST", "com.atproto.repo.putRecord", request, state, context) do
    with {:ok, grant} <- Auth.authenticate(request, context),
         {:ok, input} <- body(request),
         {:ok, did} <- own(state, grant, input["repo"]),
         :ok <- unchecked(input),
         {:ok, {_, collection, rkey, data}} <-
           Records.prepare(:update, input["collection"], input["rkey"], input["record"]),
         {:ok, result} <-
           Store.transact(fn state, load ->
             action = if Records.get(state, load, did, collection, rkey), do: :update, else: :create

             if Auth.permits?(grant.scope, action, collection),
               do:
                 Records.write(
                   state,
                   load,
                   did,
                   [{action, collection, rkey, data}],
                   context.now,
                   input["swapCommit"]
                 ),
               else: {{:error, :scope}, %{}}
           end) do
      json(200, result |> written(did) |> hd() |> Map.put("commit", commit_view(result)))
    else
      other -> failure(other)
    end
  end

  defp xrpc("POST", "com.atproto.repo.deleteRecord", request, state, context) do
    with {:ok, grant} <- Auth.authenticate(request, context),
         {:ok, input} <- body(request),
         {:ok, did} <- own(state, grant, input["repo"]),
         {:ok, write} <- Records.prepare(:delete, input["collection"], input["rkey"]),
         :ok <- permitted(grant, [write]) do
      case Store.transact(&Records.write(&1, &2, did, [write], context.now, input["swapCommit"])) do
        {:ok, result} -> json(200, %{"commit" => commit_view(result)})
        {:error, {:missing, _}} -> json(200, %{})
        other -> failure(other)
      end
    else
      other -> failure(other)
    end
  end

  defp xrpc("POST", "com.atproto.repo.applyWrites", request, state, context) do
    with {:ok, grant} <- Auth.authenticate(request, context),
         {:ok, %{"writes" => inputs} = input} when is_list(inputs) and inputs != [] <-
           body(request),
         {:ok, did} <- own(state, grant, input["repo"]),
         :ok <- unchecked(input),
         {:ok, writes} <- prepare_all(inputs, context.now),
         :ok <- permitted(grant, writes),
         {:ok, result} <-
           Store.transact(&Records.write(&1, &2, did, writes, context.now, input["swapCommit"])) do
      json(200, %{"commit" => commit_view(result), "results" => written(result, did)})
    else
      {:ok, _} -> failure({:error, :bad_body})
      other -> failure(other)
    end
  end

  defp xrpc("GET", "com.atproto.repo.getRecord", request, state, _context) do
    with {:ok, [repo, collection, rkey]} <- required(request, ["repo", "collection", "rkey"]),
         {:ok, account} <- account(state, repo),
         %{"cid" => cid} = record <-
           Store.read(&Records.get(&1, &2, account.did, collection, rkey)),
         true <- param(request, "cid") in [nil, cid] do
      json(200, record)
    else
      {:error, _} = error -> failure(error)
      _ -> failure({:error, :no_record})
    end
  end

  defp xrpc("GET", "com.atproto.repo.listRecords", request, state, _context) do
    options = %{
      limit: request |> param("limit") |> integer(50),
      cursor: param(request, "cursor"),
      reverse: param(request, "reverse") == "true"
    }

    with {:ok, [repo, collection]} <- required(request, ["repo", "collection"]),
         {:ok, account} <- account(state, repo),
         %{} = page <- Store.read(&Records.list(&1, &2, account.did, collection, options)) do
      json(200, page)
    else
      nil -> failure({:error, :no_repo})
      other -> failure(other)
    end
  end

  defp xrpc("GET", "com.atproto.repo.describeRepo", request, state, %{config: config}) do
    with {:ok, [repo]} <- required(request, ["repo"]), {:ok, account} <- account(state, repo) do
      json(200, %{
        "handle" => account.handle,
        "did" => account.did,
        "didDoc" => Did.document(account, config.public_url),
        "collections" => Store.read(&Records.collections(&1, &2, account.did)),
        "handleIsCorrect" => true
      })
    else
      other -> failure(other)
    end
  end

  # ---- com.atproto.sync -------------------------------------------------------------------

  defp xrpc("GET", "com.atproto.sync.getRepo", request, state, _context) do
    with {:ok, head} <- head(state, param(request, "did")) do
      car(Store.read(fn _, load -> Car.encode(head.commit, Repo.export(head, load)) end))
    else
      other -> failure(other)
    end
  end

  defp xrpc("GET", "com.atproto.sync.getRecord", request, state, _context) do
    with {:ok, [did, collection, rkey]} <- required(request, ["did", "collection", "rkey"]),
         {:ok, head} <- head(state, did) do
      car(
        Store.read(fn _, load ->
          path = collection <> "/" <> rkey
          record = head.data |> Mst.get(path, load) |> List.wrap() |> Map.new(&{&1, load.(&1)})

          blocks =
            head.data |> Mst.proof(path, load) |> Map.merge(record) |> Map.delete(head.commit)

          Car.encode(head.commit, [{head.commit, load.(head.commit)} | Map.to_list(blocks)])
        end)
      )
    else
      other -> failure(other)
    end
  end

  defp xrpc("GET", "com.atproto.sync.getBlocks", request, state, _context) do
    cids = for {"cids", text} <- request.query, {:ok, cid} <- [Cid.decode(text)], do: cid

    with {:ok, head} <- head(state, param(request, "did")) do
      car(Car.encode(head.commit, for(cid <- cids, bytes = Store.block(cid), do: {cid, bytes})))
    else
      other -> failure(other)
    end
  end

  defp xrpc("GET", "com.atproto.sync.getLatestCommit", request, state, _context) do
    with {:ok, head} <- head(state, param(request, "did")) do
      json(200, %{"cid" => Cid.encode(head.commit), "rev" => head.rev})
    else
      other -> failure(other)
    end
  end

  defp xrpc("GET", "com.atproto.sync.getRepoStatus", request, state, _context) do
    with {:ok, head} <- head(state, param(request, "did")) do
      json(200, %{"did" => param(request, "did"), "active" => true, "rev" => head.rev})
    else
      other -> failure(other)
    end
  end

  defp xrpc("GET", "com.atproto.sync.listRepos", _request, state, _context) do
    repos =
      state.heads
      |> Enum.sort()
      |> Enum.map(fn {did, head} ->
        %{"did" => did, "head" => Cid.encode(head.commit), "rev" => head.rev, "active" => true}
      end)

    json(200, %{"repos" => repos})
  end

  defp xrpc("GET", "com.atproto.sync.listBlobs", _request, _state, _context),
    do: json(200, %{"cids" => []})

  defp xrpc("GET", "com.atproto.sync.subscribeRepos", request, _state, _context) do
    if request.headers |> Map.get("upgrade", "") |> String.downcase() == "websocket",
      do: %{status: :websocket, headers: [], cursor: request |> param("cursor") |> integer(nil)},
      else: error(400, "InvalidRequest", "This route is a WebSocket.")
  end

  # ---- com.atproto.identity ---------------------------------------------------------------

  defp xrpc("GET", "com.atproto.identity.resolveHandle", request, state, _context) do
    with {:ok, [handle]} <- required(request, ["handle"]),
         %{did: did} <- State.account(state, handle) do
      json(200, %{"did" => did})
    else
      nil -> error(400, "HandleNotFound", "This server has no account with this handle.")
      other -> failure(other)
    end
  end

  defp xrpc(_method, name, _request, _state, _context),
    do: error(501, "MethodNotImplemented", "This server does not have the method #{name}.")

  # ---- helpers ----------------------------------------------------------------------------

  defp head(state, did) when is_binary(did) do
    case Map.get(state.heads, did) do
      nil -> {:error, :no_repo}
      head -> {:ok, head}
    end
  end

  defp head(_state, _did), do: {:error, :param}

  defp integer(nil, default), do: default

  defp integer(text, default) do
    case Integer.parse(text) do
      {n, ""} -> n
      _ -> default
    end
  end

  defp written(%{ops: ops}, did) do
    Enum.map(ops, fn
      %{action: :delete} ->
        %{"$type" => "com.atproto.repo.applyWrites#deleteResult"}

      %{action: action, path: path, cid: cid} ->
        %{
          "$type" => "com.atproto.repo.applyWrites##{action}Result",
          "uri" => Records.uri(did, path),
          "cid" => Cid.encode(cid),
          "validationStatus" => "unknown"
        }
    end)
  end

  defp prepare_all(inputs, now) do
    inputs
    |> Enum.with_index()
    |> Enum.reduce_while({:ok, []}, fn {input, index}, {:ok, writes} ->
      action =
        case is_map(input) && input["$type"] do
          "com.atproto.repo.applyWrites#create" -> :create
          "com.atproto.repo.applyWrites#update" -> :update
          "com.atproto.repo.applyWrites#delete" -> :delete
          _ -> nil
        end

      rkey = action && (input["rkey"] || (action == :create && Tid.encode(now + index)))

      case action && Records.prepare(action, input["collection"], rkey, input["value"]) do
        {:ok, write} -> {:cont, {:ok, [write | writes]}}
        nil -> {:halt, {:error, :bad_body}}
        error -> {:halt, error}
      end
    end)
    |> case do
      {:ok, writes} -> {:ok, Enum.reverse(writes)}
      error -> error
    end
  end

  defp invited(code, given)
       when is_binary(code) and is_binary(given) and byte_size(code) == byte_size(given),
       do: if(:crypto.hash_equals(code, given), do: :ok, else: {:error, :invite})

  defp invited(_, _), do: {:error, :invite}

  @doc """
  Makes an account: checks the handle and the password, makes the DID, then writes the
  account and its empty repository. Also for the shell of the board (see `Pds.Admin`).
  """
  def create_account(handle, password, %{config: config, now: now} = context) do
    cond do
      not Accounts.valid_handle?(handle, config.hostname) ->
        {:error, :handle}

      not (is_binary(password) and String.length(password) >= 8) ->
        {:error, :password}

      true ->
        secrets = Accounts.secrets()

        with {:ok, did, extra} <- make_did(config.did_method, handle, secrets.key, context) do
          params =
            secrets
            |> Map.merge(extra)
            |> Map.merge(%{did: did, handle: handle, password: password})

          Store.transact(&Accounts.create(&1, &2, params, now))
        end
    end
  end

  defp make_did(:web, handle, _key, _context), do: {:ok, Did.web(handle), %{}}

  defp make_did(:plc, handle, key, %{config: config, post: post}) do
    rotation = Keys.generate(:p256)
    {did, operation} = Did.plc_genesis(rotation, key, handle, config.public_url)

    case post.(config.plc_url <> "/" <> did, Json.encode(operation)) do
      {:ok, status, _} when status in 200..299 -> {:ok, did, %{rotation_key: rotation}}
      _ -> {:error, :plc}
    end
  end
end
