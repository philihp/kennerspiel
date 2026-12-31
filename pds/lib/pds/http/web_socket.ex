defmodule Pds.Http.WebSocket do
  @moduledoc """
  The WebSocket of `com.atproto.sync.subscribeRepos`: the server sends binary frames, and
  the client sends only ping and close.
  """
  import Bitwise
  alias Pds.{Firehose, Store}

  @guid "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

  @spec accept_key(String.t()) :: String.t()
  def accept_key(key), do: :sha |> :crypto.hash(key <> @guid) |> Base.encode64()

  @doc "A server frame: not masked. Opcode 2 is binary, 8 is close, 9 is ping, 10 is pong."
  @spec frame(0..15, binary) :: iodata
  def frame(opcode, payload) do
    size = byte_size(payload)

    length =
      cond do
        size < 126 -> <<size>>
        size < 0x10000 -> <<126, size::16>>
        true -> <<127, size::64>>
      end

    [<<1::1, 0::3, opcode::4>>, length, payload]
  end

  @doc "Reads one client frame from a buffer: `{opcode, payload, rest}`, `:more` or `:error`."
  def parse(<<_fin::1, _::3, opcode::4, 1::1, 126::7, size::16, rest::binary>>),
    do: masked(opcode, size, rest)

  def parse(<<_fin::1, _::3, opcode::4, 1::1, 127::7, size::64, rest::binary>>),
    do: masked(opcode, size, rest)

  def parse(<<_fin::1, _::3, opcode::4, 1::1, size::7, rest::binary>>) when size < 126,
    do: masked(opcode, size, rest)

  def parse(<<_::8, 0::1, _::7, _::binary>>), do: :error
  def parse(_), do: :more

  defp masked(opcode, size, <<mask::binary-4, rest::binary>>) when byte_size(rest) >= size,
    do:
      {opcode, unmask(binary_part(rest, 0, size), mask),
       binary_part(rest, size, byte_size(rest) - size)}

  defp masked(_, _, _), do: :more

  defp unmask(payload, <<a, b, c, d>>) do
    payload
    |> :binary.bin_to_list()
    |> Enum.zip(Stream.cycle([a, b, c, d]))
    |> Enum.map(fn {byte, key} -> bxor(byte, key) end)
    |> :binary.list_to_bin()
  end

  @doc false
  def run(socket, %{headers: headers}, %{cursor: cursor}) do
    key = Map.get(headers, "sec-websocket-key", "")

    upgrade = [
      {"upgrade", "websocket"},
      {"connection", "Upgrade"},
      {"sec-websocket-accept", accept_key(key)}
    ]

    :ok =
      :gen_tcp.send(socket, [
        "HTTP/1.1 101 Switching Protocols\r\n",
        Enum.map(upgrade, fn {k, v} -> [k, ": ", v, "\r\n"] end),
        "\r\n"
      ])

    case catch_up(socket, cursor) do
      :ok ->
        :ok = :inet.setopts(socket, active: :once)
        loop(socket, "")

      _ ->
        :gen_tcp.send(socket, [frame(2, Firehose.future_cursor()), frame(8, <<1008::16>>)])
    end

    :closed
  end

  # Sends the frames after the cursor, then the store sends the new frames as messages.
  defp catch_up(socket, cursor) do
    case Store.subscribe(cursor) do
      {:ok, frames} -> send_all(socket, frames)
      {:more, frames, cursor} -> with :ok <- send_all(socket, frames), do: catch_up(socket, cursor)
      {:error, :future_cursor} -> :error
    end
  end

  defp send_all(_socket, []), do: :ok
  defp send_all(socket, frames), do: :gen_tcp.send(socket, Enum.map(frames, &frame(2, &1)))

  defp loop(socket, buffer) do
    receive do
      {:firehose, frame} ->
        with :ok <- :gen_tcp.send(socket, frame(2, frame)), do: loop(socket, buffer)

      {:tcp, ^socket, data} ->
        case client_frames(socket, buffer <> data) do
          {:ok, buffer} ->
            :ok = :inet.setopts(socket, active: :once)
            loop(socket, buffer)

          :close ->
            :ok
        end

      {:tcp_closed, ^socket} ->
        :ok

      {:tcp_error, ^socket, _} ->
        :ok
    after
      # A ping each 30 seconds keeps the connection open through proxies.
      30_000 ->
        with :ok <- :gen_tcp.send(socket, frame(9, "")), do: loop(socket, buffer)
    end
  end

  defp client_frames(socket, buffer) do
    case parse(buffer) do
      {8, _, _} ->
        :gen_tcp.send(socket, frame(8, ""))
        :close

      {9, payload, rest} ->
        :gen_tcp.send(socket, frame(10, payload))
        client_frames(socket, rest)

      {_, _, rest} ->
        client_frames(socket, rest)

      :more when byte_size(buffer) < 65_536 ->
        {:ok, buffer}

      _ ->
        :close
    end
  end
end
