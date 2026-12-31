defmodule Pds.Http do
  @moduledoc """
  A small HTTP/1.1 server on `gen_tcp`.

  The Erlang runtime reads the request line and the headers (`packet: :http_bin`), thus this
  module has no text parser of its own. It reads bodies with a `content-length`, keeps a
  connection open for more requests, and changes a connection to a WebSocket for the event
  stream. TLS is the work of a proxy in front of the board.

  The handler is a function `request -> response` (see `Pds.Api`).
  """
  use GenServer
  require Logger

  @max_body 2 * 1024 * 1024
  @max_headers 100
  @idle 30_000
  @reasons %{
    101 => "Switching Protocols",
    200 => "OK",
    201 => "Created",
    204 => "No Content",
    303 => "See Other",
    400 => "Bad Request",
    401 => "Unauthorized",
    403 => "Forbidden",
    404 => "Not Found",
    413 => "Payload Too Large",
    500 => "Internal Server Error",
    501 => "Not Implemented",
    502 => "Bad Gateway"
  }

  def start_link(opts), do: GenServer.start_link(__MODULE__, opts, name: opts[:name] || __MODULE__)

  @doc "The port of the listener. A test starts the server on port 0 and reads the port here."
  def port(server \\ __MODULE__), do: GenServer.call(server, :port)

  @impl true
  def init(opts) do
    options = [
      :binary,
      packet: :http_bin,
      packet_size: 16_384,
      active: false,
      reuseaddr: true,
      backlog: 128,
      send_timeout: 15_000,
      send_timeout_close: true
    ]

    {:ok, listener} = :gen_tcp.listen(Keyword.fetch!(opts, :port), options)
    handler = Keyword.fetch!(opts, :handler)

    open = :counters.new(1, [])
    limit = Keyword.get(opts, :connections, 200)

    for _ <- 1..Keyword.get(opts, :acceptors, 4),
        do: spawn_link(fn -> accept(listener, handler, open, limit) end)

    {:ok, listener}
  end

  @impl true
  def handle_call(:port, _from, listener),
    do: {:reply, listener |> :inet.port() |> elem(1), listener}

  # At most `limit` connections are open: the board has little memory.
  defp accept(listener, handler, open, limit) do
    case :gen_tcp.accept(listener) do
      {:ok, socket} ->
        if :counters.get(open, 1) < limit do
          :counters.add(open, 1, 1)

          pid =
            spawn(fn ->
              receive do
                :start -> serve(socket, handler)
              end

              :counters.sub(open, 1, 1)
            end)

          :ok = :gen_tcp.controlling_process(socket, pid)
          send(pid, :start)
        else
          :gen_tcp.close(socket)
        end

        accept(listener, handler, open, limit)

      {:error, :closed} ->
        :ok

      {:error, _} ->
        accept(listener, handler, open, limit)
    end
  end

  # One connection: requests in sequence until the client closes it.
  defp serve(socket, handler) do
    with {:ok, request} <- read(socket),
         response = respond(handler, request),
         :ok <- write(socket, request, response),
         true <- keep?(request, response) do
      serve(socket, handler)
    else
      {:reject, status} -> send_response(socket, status, [{"connection", "close"}], "")
      _ -> :ok
    end

    :gen_tcp.close(socket)
  catch
    _, _ -> :gen_tcp.close(socket)
  end

  defp respond(handler, request) do
    handler.(request)
  catch
    kind, reason ->
      Logger.error("request failed: " <> Exception.format(kind, reason, __STACKTRACE__))
      Pds.Reply.error(500, "InternalServerError", "The server could not do this.")
  end

  defp keep?(%{headers: headers}, %{status: status}),
    do: is_integer(status) and String.downcase(Map.get(headers, "connection", "")) != "close"

  # ---- read -------------------------------------------------------------------------------

  defp read(socket) do
    :ok = :inet.setopts(socket, packet: :http_bin)

    with {:ok, {:http_request, method, {:abs_path, target}, _version}} <-
           :gen_tcp.recv(socket, 0, @idle),
         {:ok, headers} <- headers(socket, %{}, 0),
         {:ok, body} <- body(socket, headers) do
      {path, query} =
        case String.split(target, "?", parts: 2) do
          [path, query] -> {path, query}
          [path] -> {path, ""}
        end

      {:ok,
       %{
         method: method |> to_string() |> String.upcase(),
         path: path,
         query: decode_query(query),
         headers: headers,
         body: body,
         host: headers |> Map.get("host", "") |> String.downcase() |> String.replace(~r/:\d+$/, "")
       }}
    else
      {:reject, status} -> {:reject, status}
      {:ok, _not_a_request} -> {:reject, 400}
      _ -> :error
    end
  end

  defp decode_query(query) do
    query |> URI.query_decoder() |> Enum.to_list()
  rescue
    _ -> []
  end

  defp headers(_socket, _acc, count) when count > @max_headers, do: {:reject, 400}

  defp headers(socket, acc, count) do
    case :gen_tcp.recv(socket, 0, @idle) do
      {:ok, {:http_header, _, name, _, value}} ->
        headers(socket, Map.put(acc, name |> to_string() |> String.downcase(), value), count + 1)

      {:ok, :http_eoh} ->
        {:ok, acc}

      _ ->
        :error
    end
  end

  defp body(socket, headers) do
    :ok = :inet.setopts(socket, packet: :raw)

    case {Map.get(headers, "content-length"), Map.has_key?(headers, "transfer-encoding")} do
      {_, true} ->
        {:reject, 400}

      {nil, false} ->
        {:ok, ""}

      {text, false} ->
        case Integer.parse(text) do
          {0, ""} -> {:ok, ""}
          {size, ""} when size > 0 and size <= @max_body -> :gen_tcp.recv(socket, size, @idle)
          {size, ""} when size > @max_body -> {:reject, 413}
          _ -> {:reject, 400}
        end
    end
  end

  # ---- write ------------------------------------------------------------------------------

  defp write(socket, request, %{status: :websocket} = response),
    do: Pds.Http.WebSocket.run(socket, request, response)

  defp write(socket, _request, %{status: status, headers: headers, body: body}),
    do: send_response(socket, status, headers, body)

  @doc false
  def send_response(socket, status, headers, body) do
    lines =
      [{"content-length", Integer.to_string(IO.iodata_length(body))} | headers]
      |> Enum.map(fn {name, value} -> [name, ": ", clean(value), "\r\n"] end)

    :gen_tcp.send(socket, [
      "HTTP/1.1 ",
      Integer.to_string(status),
      " ",
      Map.get(@reasons, status, "Status"),
      "\r\n",
      lines,
      "\r\n",
      body
    ])
  end

  # A header value cannot contain a line end.
  defp clean(value), do: String.replace(value, ["\r", "\n"], " ")
end
