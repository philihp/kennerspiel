defmodule Pds.Varint do
  @moduledoc "Unsigned LEB128 integers, as CAR files and multicodec use them."
  import Bitwise

  @spec encode(non_neg_integer) :: binary
  def encode(n) when n < 0x80, do: <<n>>
  def encode(n), do: <<1::1, n &&& 0x7F::7, encode(n >>> 7)::binary>>

  @doc "Returns `{integer, rest}` or `:error`."
  @spec decode(binary) :: {non_neg_integer, binary} | :error
  def decode(bin), do: decode(bin, 0, 0)

  defp decode(<<1::1, b::7, rest::binary>>, acc, shift) when shift < 63,
    do: decode(rest, acc ||| b <<< shift, shift + 7)

  defp decode(<<0::1, b::7, rest::binary>>, acc, shift), do: {acc ||| b <<< shift, rest}
  defp decode(_, _, _), do: :error
end
