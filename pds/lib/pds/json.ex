defmodule Pds.Json do
  @moduledoc """
  A small JSON encoder and decoder.

  Elixir 1.18 has a `JSON` module, but this code must also compile on older versions.
  `encode/1` writes map keys in sorted sequence, thus equal values give equal text.
  """

  @max_depth 64

  @spec encode(term) :: binary
  def encode(value), do: value |> enc() |> IO.iodata_to_binary()

  defp enc(nil), do: "null"
  defp enc(true), do: "true"
  defp enc(false), do: "false"
  defp enc(n) when is_integer(n), do: Integer.to_string(n)
  defp enc(n) when is_float(n), do: Float.to_string(n)
  defp enc(a) when is_atom(a), do: a |> Atom.to_string() |> enc()
  defp enc(text) when is_binary(text), do: [?", escape(text, ""), ?"]
  defp enc(list) when is_list(list), do: [?[, list |> Enum.map(&enc/1) |> Enum.intersperse(?,), ?]]

  defp enc(map) when is_map(map) do
    pairs =
      map
      |> Enum.map(fn {k, v} -> {to_string(k), v} end)
      |> Enum.sort()
      |> Enum.map(fn {k, v} -> [enc(k), ?:, enc(v)] end)
      |> Enum.intersperse(?,)

    [?{, pairs, ?}]
  end

  defp escape(<<>>, acc), do: acc
  defp escape(<<?", rest::binary>>, acc), do: escape(rest, <<acc::binary, ?\\, ?">>)
  defp escape(<<?\\, rest::binary>>, acc), do: escape(rest, <<acc::binary, ?\\, ?\\>>)
  defp escape(<<?\n, rest::binary>>, acc), do: escape(rest, <<acc::binary, ?\\, ?n>>)
  defp escape(<<?\r, rest::binary>>, acc), do: escape(rest, <<acc::binary, ?\\, ?r>>)
  defp escape(<<?\t, rest::binary>>, acc), do: escape(rest, <<acc::binary, ?\\, ?t>>)

  defp escape(<<c, rest::binary>>, acc) when c < 0x20,
    do: escape(rest, <<acc::binary, "\\u", hex4(c)::binary>>)

  defp escape(<<c::utf8, rest::binary>>, acc), do: escape(rest, <<acc::binary, c::utf8>>)

  defp hex4(c), do: c |> Integer.to_string(16) |> String.pad_leading(4, "0")

  @spec decode(binary) :: {:ok, term} | :error
  def decode(text) when is_binary(text) do
    {value, rest} = text |> ws() |> value(0)
    if ws(rest) == "", do: {:ok, value}, else: :error
  catch
    :bad_json -> :error
  end

  def decode(_), do: :error

  defp ws(<<c, rest::binary>>) when c in ~c" \t\n\r", do: ws(rest)
  defp ws(rest), do: rest

  # A limit on the depth keeps the memory of a hostile body small.
  defp value(_text, depth) when depth > @max_depth, do: throw(:bad_json)
  defp value(<<"null", rest::binary>>, _depth), do: {nil, rest}
  defp value(<<"true", rest::binary>>, _depth), do: {true, rest}
  defp value(<<"false", rest::binary>>, _depth), do: {false, rest}
  defp value(<<?", rest::binary>>, _depth), do: string(rest, "")
  defp value(<<?[, rest::binary>>, depth), do: rest |> ws() |> array([], depth + 1)
  defp value(<<?{, rest::binary>>, depth), do: rest |> ws() |> object([], depth + 1)
  defp value(<<c, _::binary>> = text, _depth) when c == ?- or c in ?0..?9, do: number(text)
  defp value(_, _depth), do: throw(:bad_json)

  defp array(<<?], rest::binary>>, [], _depth), do: {[], rest}

  defp array(text, acc, depth) do
    {item, rest} = value(text, depth)

    case ws(rest) do
      <<?,, rest::binary>> -> rest |> ws() |> array([item | acc], depth)
      <<?], rest::binary>> -> {Enum.reverse([item | acc]), rest}
      _ -> throw(:bad_json)
    end
  end

  defp object(<<?}, rest::binary>>, [], _depth), do: {%{}, rest}

  defp object(<<?", rest::binary>>, acc, depth) do
    {key, rest} = string(rest, "")

    with <<?:, rest::binary>> <- ws(rest),
         {item, rest} = rest |> ws() |> value(depth),
         acc = [{key, item} | acc] do
      case ws(rest) do
        <<?,, rest::binary>> -> rest |> ws() |> object(acc, depth)
        <<?}, rest::binary>> -> {Map.new(acc), rest}
        _ -> throw(:bad_json)
      end
    else
      _ -> throw(:bad_json)
    end
  end

  defp object(_, _, _), do: throw(:bad_json)

  defp string(<<?", rest::binary>>, acc), do: {acc, rest}
  defp string(<<?\\, ?u, rest::binary>>, acc), do: unicode(rest, acc)

  defp string(<<?\\, c, rest::binary>>, acc) do
    char =
      case c do
        ?" -> ?"
        ?\\ -> ?\\
        ?/ -> ?/
        ?b -> ?\b
        ?f -> ?\f
        ?n -> ?\n
        ?r -> ?\r
        ?t -> ?\t
        _ -> throw(:bad_json)
      end

    string(rest, <<acc::binary, char>>)
  end

  defp string(<<c::utf8, rest::binary>>, acc) when c >= 0x20,
    do: string(rest, <<acc::binary, c::utf8>>)

  defp string(_, _), do: throw(:bad_json)

  defp unicode(<<h::binary-4, rest::binary>>, acc) do
    case {hex(h), rest} do
      {hi, <<?\\, ?u, l::binary-4, rest::binary>>} when hi in 0xD800..0xDBFF ->
        lo = hex(l)
        if lo not in 0xDC00..0xDFFF, do: throw(:bad_json)
        code = 0x10000 + (hi - 0xD800) * 0x400 + (lo - 0xDC00)
        string(rest, <<acc::binary, code::utf8>>)

      {code, rest} when code not in 0xD800..0xDFFF ->
        string(rest, <<acc::binary, code::utf8>>)

      _ ->
        throw(:bad_json)
    end
  end

  defp unicode(_, _), do: throw(:bad_json)

  defp hex(text) do
    case Integer.parse(text, 16) do
      {n, ""} -> n
      _ -> throw(:bad_json)
    end
  end

  defp number(text) do
    {digits, rest} = span(text, 0)

    parsed =
      if String.contains?(digits, [".", "e", "E"]),
        do: Float.parse(float_form(digits)),
        else: Integer.parse(digits)

    case parsed do
      {n, ""} -> {n, rest}
      _ -> throw(:bad_json)
    end
  end

  # `Float.parse/1` needs a fraction before an exponent: "1e3" becomes "1.0e3".
  defp float_form(digits) do
    if String.contains?(digits, "."),
      do: digits,
      else: String.replace(digits, ~r/[eE]/, ".0e", global: false)
  end

  # No `size(n)` in a pattern: Elixir 1.20 wants `^n` there and Elixir 1.14 refuses it.
  defp span(text, n) when n < byte_size(text) do
    if number_char?(:binary.at(text, n)),
      do: span(text, n + 1),
      else: split_at(text, n)
  end

  defp span(text, n), do: split_at(text, n)

  defp number_char?(c), do: c in ~c"+-.eE" or c in ?0..?9

  defp split_at(text, n), do: {binary_part(text, 0, n), binary_part(text, n, byte_size(text) - n)}
end
