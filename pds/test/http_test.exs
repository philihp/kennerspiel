defmodule Pds.HttpTest do
  use Pds.ApiCase
  alias Pds.{Api, Cbor, Http, Json}
  alias Pds.Http.WebSocket

  setup do
    context = context(%{now: 1_798_675_200_000_000})

    handler = fn
      %{path: "/boom"} -> raise "broken"
      request -> Api.call(request, context)
    end

    start_supervised!({Http, port: 0, handler: handler, name: :http_test})
    {:ok, port: Http.port(:http_test)}
  end

  defp connect(port) do
    {:ok, socket} = :gen_tcp.connect(~c"127.0.0.1", port, [:binary, active: false])
    socket
  end

  defp send_request(socket, method, path, headers \\ [], body \\ "") do
    lines =
      Enum.map([{"host", "pds.test"}, {"content-length", byte_size(body)} | headers], fn {k, v} ->
        "#{k}: #{v}\r\n"
      end)

    :ok = :gen_tcp.send(socket, ["#{method} #{path} HTTP/1.1\r\n", lines, "\r\n", body])
  end

  # Reads one response with a content-length.
  defp response(socket, buffer \\ "") do
    case String.split(buffer, "\r\n\r\n", parts: 2) do
      [head, rest] ->
        ["HTTP/1.1 " <> status | lines] = String.split(head, "\r\n")

        headers =
          Map.new(lines, fn line -> line |> String.split(": ", parts: 2) |> List.to_tuple() end)

        size = String.to_integer(headers["content-length"] || "0")

        if byte_size(rest) >= size,
          do: %{
            status: status |> String.split(" ") |> hd() |> String.to_integer(),
            headers: headers,
            body: binary_part(rest, 0, size)
          },
          else: more(socket, buffer)

      _ ->
        more(socket, buffer)
    end
  end

  defp more(socket, buffer) do
    {:ok, data} = :gen_tcp.recv(socket, 0, 2000)
    response(socket, buffer <> data)
  end

  test "one connection serves requests in sequence", %{port: port} do
    socket = connect(port)
    send_request(socket, "GET", "/xrpc/_health")
    health = response(socket)
    assert health.status == 200
    assert health.headers["content-type"] == "application/json"
    assert health.headers["access-control-allow-origin"] == "*"
    assert Json.decode(health.body) == {:ok, %{"version" => "0.1.0"}}

    send_request(socket, "GET", "/xrpc/com.atproto.identity.resolveHandle?handle=none.pds.test")
    assert response(socket).status == 400

    send_request(socket, "OPTIONS", "/xrpc/com.atproto.repo.createRecord")
    assert response(socket).status == 204

    send_request(socket, "GET", "/.well-known/did.json", [{"connection", "close"}])
    assert response(socket).status == 200
    assert :gen_tcp.recv(socket, 0, 1000) == {:error, :closed}
  end

  test "a request with a body, and the host header gives the handle", %{port: port} do
    alice = account("alice")
    socket = connect(port)
    body = Json.encode(%{identifier: alice.handle, password: "password-alice"})

    send_request(
      socket,
      "POST",
      "/xrpc/com.atproto.server.createSession",
      [{"content-type", "application/json"}],
      body
    )

    session = response(socket)
    assert session.status == 200
    assert {:ok, %{"did" => did, "accessJwt" => _}} = Json.decode(session.body)
    assert did == alice.did

    :ok =
      :gen_tcp.send(
        socket,
        "GET /.well-known/atproto-did HTTP/1.1\r\nHost: Alice.PDS.test:8080\r\n\r\n"
      )

    assert response(socket).body == alice.did
  end

  test "bad requests are refused and a failure of the handler is a 500", %{port: port} do
    socket = connect(port)

    :ok =
      :gen_tcp.send(
        socket,
        "POST /xrpc/x HTTP/1.1\r\nhost: pds.test\r\ncontent-length: 99999999\r\n\r\n"
      )

    assert response(socket).status == 413

    socket = connect(port)

    :ok =
      :gen_tcp.send(
        socket,
        "POST /xrpc/x HTTP/1.1\r\nhost: pds.test\r\ntransfer-encoding: chunked\r\n\r\n"
      )

    assert response(socket).status == 400

    socket = connect(port)
    :ok = :gen_tcp.send(socket, "this is not http\r\n\r\n")
    assert response(socket).status == 400
    assert :gen_tcp.recv(socket, 0, 1000) == {:error, :closed}

    socket = connect(port)

    ExUnit.CaptureLog.capture_log(fn ->
      send_request(socket, "GET", "/boom")
      assert response(socket).status == 500
    end)

    send_request(socket, "GET", "/xrpc/_health")
    assert response(socket).status == 200
  end

  # ---- WebSocket --------------------------------------------------------------------------

  defp upgrade(port, path) do
    socket = connect(port)

    headers = [
      {"upgrade", "websocket"},
      {"connection", "Upgrade"},
      {"sec-websocket-key", "dGhlIHNhbXBsZSBub25jZQ=="},
      {"sec-websocket-version", "13"}
    ]

    send_request(socket, "GET", path, headers)
    {:ok, data} = :gen_tcp.recv(socket, 0, 2000)
    [head, rest] = String.split(data, "\r\n\r\n", parts: 2)
    {socket, head, rest}
  end

  # Reads one server frame: `{opcode, payload, rest}`.
  defp frame(socket, buffer) do
    case buffer do
      <<1::1, 0::3, opcode::4, 0::1, 126::7, size::16, payload::binary-size(size), rest::binary>> ->
        {opcode, payload, rest}

      <<1::1, 0::3, opcode::4, 0::1, 127::7, size::64, payload::binary-size(size), rest::binary>> ->
        {opcode, payload, rest}

      <<1::1, 0::3, opcode::4, 0::1, size::7, payload::binary-size(size), rest::binary>>
      when size < 126 ->
        {opcode, payload, rest}

      _ ->
        {:ok, data} = :gen_tcp.recv(socket, 0, 2000)
        frame(socket, buffer <> data)
    end
  end

  defp event(payload) do
    {:ok, header, rest} = Cbor.decode(payload)
    {header["t"], Cbor.decode!(rest)}
  end

  defp masked(opcode, payload) do
    mask = <<1, 2, 3, 4>>

    hidden =
      payload
      |> :binary.bin_to_list()
      |> Enum.with_index()
      |> Enum.map(fn {b, i} -> Bitwise.bxor(b, :binary.at(mask, rem(i, 4))) end)
      |> :binary.list_to_bin()

    <<1::1, 0::3, opcode::4, 1::1, byte_size(payload)::7, mask::binary, hidden::binary>>
  end

  test "the handshake and the frames are as RFC 6455 says" do
    assert WebSocket.accept_key("dGhlIHNhbXBsZSBub25jZQ==") == "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
    assert IO.iodata_to_binary(WebSocket.frame(2, "abc")) == <<0x82, 3, "abc">>

    assert <<0x82, 126, 300::16, _::binary-300>> =
             IO.iodata_to_binary(WebSocket.frame(2, :binary.copy("x", 300)))

    assert <<0x82, 127, 70_000::64, _::binary>> =
             IO.iodata_to_binary(WebSocket.frame(2, :binary.copy("x", 70_000)))

    assert WebSocket.parse(masked(9, "ping") <> "rest") == {9, "ping", "rest"}
    assert WebSocket.parse(binary_part(masked(9, "ping"), 0, 5)) == :more
    assert WebSocket.parse(<<0x82, 3, "abc">>) == :error
  end

  test "the event stream sends new commits, and answers a ping", %{port: port} do
    alice = account("alice")
    {socket, head, rest} = upgrade(port, "/xrpc/com.atproto.sync.subscribeRepos")
    assert head =~ "101 Switching Protocols"
    assert head =~ "sec-websocket-accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo="

    :ok = :gen_tcp.send(socket, masked(9, "hello"))
    assert {10, "hello", rest} = frame(socket, rest)

    post("/xrpc/com.atproto.repo.createRecord",
      headers: bearer(alice.access),
      body: %{repo: alice.did, collection: "com.kennerspiel.ora.game", record: %{command: "CONFIG"}}
    )

    assert {2, payload, rest} = frame(socket, rest)

    assert {"#commit", %{"seq" => 4, "repo" => repo, "ops" => [%{"action" => "create"}]}} =
             event(payload)

    assert repo == alice.did

    :ok = :gen_tcp.send(socket, masked(8, ""))
    assert {8, _, _} = frame(socket, rest)
    assert :gen_tcp.recv(socket, 0, 1000) == {:error, :closed}
  end

  test "a cursor gives the events after it, and a cursor in the future is an error", %{port: port} do
    alice = account("alice")
    {socket, _, rest} = upgrade(port, "/xrpc/com.atproto.sync.subscribeRepos?cursor=1")
    assert {2, second, rest} = frame(socket, rest)
    assert {2, third, _} = frame(socket, rest)
    assert {"#account", %{"seq" => 2}} = event(second)
    assert {"#commit", %{"seq" => 3, "repo" => repo}} = event(third)
    assert repo == alice.did

    {socket, _, rest} = upgrade(port, "/xrpc/com.atproto.sync.subscribeRepos?cursor=99")
    assert {2, payload, rest} = frame(socket, rest)
    assert {:ok, %{"op" => -1}, body} = Cbor.decode(payload)
    assert Cbor.decode!(body)["error"] == "FutureCursor"
    assert {8, _, _} = frame(socket, rest)

    socket = connect(port)
    send_request(socket, "GET", "/xrpc/com.atproto.sync.subscribeRepos")
    assert response(socket).status == 400
  end
end
