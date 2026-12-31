defmodule Pds.Cbor do
  @moduledoc """
  DAG-CBOR, the binary format of all blocks in a repository.

  The data model in Elixir:

    * an integer, `true`, `false`, `nil`
    * a binary is a text string
    * `{:bytes, binary}` is a byte string
    * `%Pds.Cid{}` is a link
    * a list
    * a map with text keys (atom keys are written as text)

  `encode/1` always gives the same bytes for the same value: the shortest integer form and
  map keys in the DAG-CBOR sequence (length first, then bytes). Floats are not permitted,
  because atproto records cannot contain them.
  """
  alias Pds.Cid

  @type value ::
          integer
          | boolean
          | nil
          | binary
          | {:bytes, binary}
          | Cid.t()
          | [value]
          | %{binary => value}

  @spec encode(value) :: binary
  def encode(value), do: value |> enc() |> IO.iodata_to_binary()

  defp enc(n) when is_integer(n) and n >= 0, do: head(0, n)
  defp enc(n) when is_integer(n), do: head(1, -1 - n)
  defp enc(true), do: <<0xF5>>
  defp enc(false), do: <<0xF4>>
  defp enc(nil), do: <<0xF6>>
  defp enc({:bytes, bin}) when is_binary(bin), do: [head(2, byte_size(bin)), bin]
  defp enc(text) when is_binary(text), do: [head(3, byte_size(text)), text]
  defp enc(list) when is_list(list), do: [head(4, length(list)) | Enum.map(list, &enc/1)]

  defp enc(%Cid{} = cid) do
    bin = <<0, Cid.bytes(cid)::binary>>
    [<<0xD8, 42>>, head(2, byte_size(bin)), bin]
  end

  defp enc(map) when is_map(map) and not is_struct(map) do
    pairs =
      map
      |> Enum.map(fn {k, v} -> {to_string(k), v} end)
      |> Enum.sort_by(fn {k, _} -> {byte_size(k), k} end)
      |> Enum.map(fn {k, v} -> [enc(k), enc(v)] end)

    [head(5, length(pairs)) | pairs]
  end

  defp head(major, n) when n < 24, do: <<major::3, n::5>>
  defp head(major, n) when n < 0x100, do: <<major::3, 24::5, n::8>>
  defp head(major, n) when n < 0x10000, do: <<major::3, 25::5, n::16>>
  defp head(major, n) when n < 0x100000000, do: <<major::3, 26::5, n::32>>
  defp head(major, n) when n < 0x10000000000000000, do: <<major::3, 27::5, n::64>>

  @doc "Decodes one value. Returns `{:ok, value, rest}` or `:error`."
  @spec decode(binary) :: {:ok, value, binary} | :error
  def decode(bin) do
    {value, rest} = dec(bin)
    {:ok, value, rest}
  catch
    :bad_cbor -> :error
  end

  @doc "Decodes a binary that contains one value and nothing more."
  @spec decode!(binary) :: value
  def decode!(bin) do
    {:ok, value, ""} = decode(bin)
    value
  end

  defp dec(<<0xF4, rest::binary>>), do: {false, rest}
  defp dec(<<0xF5, rest::binary>>), do: {true, rest}
  defp dec(<<0xF6, rest::binary>>), do: {nil, rest}

  defp dec(<<0xD8, 42, rest::binary>>) do
    with {{:bytes, <<0, cid::binary>>}, rest} <- dec(rest), {:ok, cid} <- Cid.from_bytes(cid) do
      {cid, rest}
    else
      _ -> throw(:bad_cbor)
    end
  end

  defp dec(<<major::3, info::5, rest::binary>>) when major < 6 do
    {n, rest} = arg(info, rest)
    body(major, n, rest)
  end

  defp dec(_), do: throw(:bad_cbor)

  defp arg(info, rest) when info < 24, do: {info, rest}
  defp arg(24, <<n::8, rest::binary>>), do: {n, rest}
  defp arg(25, <<n::16, rest::binary>>), do: {n, rest}
  defp arg(26, <<n::32, rest::binary>>), do: {n, rest}
  defp arg(27, <<n::64, rest::binary>>), do: {n, rest}
  defp arg(_, _), do: throw(:bad_cbor)

  defp body(0, n, rest), do: {n, rest}
  defp body(1, n, rest), do: {-1 - n, rest}

  defp body(2, n, rest) do
    {bin, rest} = take(rest, n)
    {{:bytes, bin}, rest}
  end

  defp body(3, n, rest) do
    {text, rest} = take(rest, n)
    if String.valid?(text), do: {text, rest}, else: throw(:bad_cbor)
  end

  defp body(4, n, rest), do: items(n, rest, [])
  defp body(5, n, rest), do: pairs(n, rest, [])

  defp take(bin, n) when byte_size(bin) >= n,
    do: {binary_part(bin, 0, n), binary_part(bin, n, byte_size(bin) - n)}

  defp take(_, _), do: throw(:bad_cbor)

  defp items(0, rest, acc), do: {Enum.reverse(acc), rest}

  defp items(n, rest, acc) do
    {value, rest} = dec(rest)
    items(n - 1, rest, [value | acc])
  end

  defp pairs(0, rest, acc), do: {Map.new(acc), rest}

  defp pairs(n, rest, acc) do
    case dec(rest) do
      {key, rest} when is_binary(key) ->
        {value, rest} = dec(rest)
        pairs(n - 1, rest, [{key, value} | acc])

      _ ->
        throw(:bad_cbor)
    end
  end
end
