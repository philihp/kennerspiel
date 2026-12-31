defmodule Pds.Tid do
  @moduledoc """
  Timestamp identifiers: 13 characters that sort in time sequence.

  A TID holds 53 bits of microseconds since 1970 and a 10 bit clock id.
  Record keys and the revision of each commit are TIDs.
  """
  @alphabet ~c"234567abcdefghijklmnopqrstuvwxyz"
  @values @alphabet |> Enum.with_index() |> Map.new()

  @spec encode(non_neg_integer, 0..1023) :: String.t()
  def encode(micros, clock_id \\ 0) do
    bits = <<0::2, micros::53, clock_id::10>>
    for <<q::5 <- bits>>, into: "", do: <<Enum.at(@alphabet, q)>>
  end

  @doc "Returns `{micros, clock_id}`."
  @spec decode(String.t()) :: {non_neg_integer, 0..1023}
  def decode(<<_::binary-13>> = tid) do
    <<0::2, micros::53, clock_id::10>> =
      for <<c <- tid>>, into: <<>>, do: <<Map.fetch!(@values, c)::5>>

    {micros, clock_id}
  end

  @doc "The TID for `micros` that is also later than `previous` (`nil` when there is none)."
  @spec next(String.t() | nil, non_neg_integer, 0..1023) :: String.t()
  def next(nil, micros, clock_id), do: encode(micros, clock_id)

  def next(previous, micros, clock_id),
    do: previous |> decode() |> elem(0) |> Kernel.+(1) |> max(micros) |> encode(clock_id)

  @spec valid?(term) :: boolean
  def valid?(<<first, _::binary-12>> = tid) when first in ~c"234567abcdefghij",
    do: tid |> String.to_charlist() |> Enum.all?(&is_map_key(@values, &1))

  def valid?(_), do: false
end
