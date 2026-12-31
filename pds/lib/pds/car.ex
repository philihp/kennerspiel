defmodule Pds.Car do
  @moduledoc "CAR version 1: a file of blocks with one root, the export format of a repository."
  alias Pds.{Cbor, Cid, Varint}

  @spec encode(Cid.t(), Enumerable.t()) :: binary
  def encode(root, blocks) do
    header = Cbor.encode(%{"version" => 1, "roots" => [root]})

    blocks
    |> Enum.map(fn {cid, bytes} -> frame(Cid.bytes(cid) <> bytes) end)
    |> then(&IO.iodata_to_binary([frame(header) | &1]))
  end

  defp frame(bin), do: [Varint.encode(byte_size(bin)), bin]

  @doc "Returns `{:ok, roots, blocks}`. A block whose bytes do not match its CID is an error."
  @spec decode(binary) :: {:ok, [Cid.t()], [{Cid.t(), binary}]} | :error
  def decode(bin) do
    with {header, rest} <- take(bin),
         {:ok, %{"version" => 1, "roots" => roots}, ""} <- Cbor.decode(header),
         {:ok, blocks} <- blocks(rest, []) do
      {:ok, roots, blocks}
    else
      _ -> :error
    end
  end

  defp take(bin) do
    with {size, rest} when byte_size(rest) >= size <- Varint.decode(bin) do
      {binary_part(rest, 0, size), binary_part(rest, size, byte_size(rest) - size)}
    end
  end

  defp blocks("", acc), do: {:ok, Enum.reverse(acc)}

  defp blocks(bin, acc) do
    with {frame, rest} <- take(bin),
         {cid, bytes} <- Cid.take(frame),
         true <- Cid.of(cid.codec, bytes) == cid do
      blocks(rest, [{cid, bytes} | acc])
    else
      _ -> :error
    end
  end
end
