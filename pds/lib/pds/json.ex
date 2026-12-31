defmodule Pds.Json do
  @moduledoc """
  A small JSON encoder and decoder.

  Elixir 1.18 has a `JSON` module, but this code must also compile on older versions.
  `encode/1` writes map keys in sorted sequence, thus equal values give equal text.
  """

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
    {value, rest} = text |> ws() |> value()
    if ws(rest) == "", do: {:ok, value}, else: :error
  catch
    :bad_json -> :error
  end

  def decode(_), do: :error

  defp ws(<<c, rest::binary>>) when c in ~c" \t\n\r", do: ws(rest)
  defp ws(rest), do: rest

  defp value(<<"null", rest::binary>>), do: {nil, rest}
  defp value(<<"true", rest::binary>>), do: {true, rest}
  defp value(<<"false", rest::binary>>), do: {false, rest}
  defp value(<<?", rest::binary>>), do: string(rest, "")
  defp value(<<?[, rest::binary>>), do: rest |> ws() |> array([])
  defp value(<<?{, rest::binary>>), do: rest |> ws() |> object([])
  defp value(<<c, _::binary>> = text) when c == ?- or c in ?0..?9, do: number(text)
  defp value(_), do: throw(:bad_json)

  defp array(<<?], rest::binary>>, []), do: {[], rest}

  defp array(text, acc) do
    {item, rest} = value(text)

    case ws(rest) do
      <<?,, rest::binary>> -> rest |> ws() |> array([item | acc])
      <<?], rest::binary>> -> {Enum.reverse([item | acc]), rest}
      _ -> throw(:bad_json)
    end
  end

  defp object(<<?}, rest::binary>>, []), do: {%{}, rest}

  defp object(<<?", rest::binary>>, acc) do
    {key, rest} = string(rest, "")

    with <<?:, rest::binary>> <- ws(rest),
         {item, rest} = rest |> ws() |> value(),
         acc = [{key, item} | acc] do
      case ws(rest) do
        <<?,, rest::binary>> -> rest |> ws() |> object(acc)
        <<?}, rest::binary>> -> {Map.new(acc), rest}
        _ -> throw(:bad_json)
      end
    else
      _ -> throw(:bad_json)
    end
  end

  defp object(_, _), do: throw(:bad_json)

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

  defp span(text, n) do
    case text do
      <<_::binary-size(n), c, _::binary>> when c in ~c"+-.eE" or c in ?0..?9 -> span(text, n + 1)
      _ -> {binary_part(text, 0, n), binary_part(text, n, byte_size(text) - n)}
    end
  end
end
