defmodule Pds.Base58 do
  @moduledoc "Base58 with the Bitcoin alphabet, as `did:key` and Multikey use it."
  @alphabet ~c"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
  @values @alphabet |> Enum.with_index() |> Map.new()

  @spec encode(binary) :: String.t()
  def encode(bin) do
    zeros = leading(bin, 0, 0)
    String.duplicate("1", zeros) <> digits(:binary.decode_unsigned(bin), "")
  end

  defp digits(0, acc), do: acc
  defp digits(n, acc), do: digits(div(n, 58), <<Enum.at(@alphabet, rem(n, 58)), acc::binary>>)

  @spec decode(String.t()) :: {:ok, binary} | :error
  def decode(text) do
    chars = String.to_charlist(text)

    if Enum.all?(chars, &is_map_key(@values, &1)) do
      zeros = leading(text, ?1, 0)
      n = Enum.reduce(chars, 0, fn c, acc -> acc * 58 + Map.fetch!(@values, c) end)
      body = if n == 0, do: "", else: :binary.encode_unsigned(n)
      {:ok, :binary.copy(<<0>>, zeros) <> body}
    else
      :error
    end
  end

  defp leading(<<c, rest::binary>>, c, n), do: leading(rest, c, n + 1)
  defp leading(_, _, n), do: n
end
