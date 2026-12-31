defmodule Pds.Cid do
  @moduledoc """
  A content identifier: CID version 1 with a SHA-256 hash.

  atproto uses two codecs: `:dag_cbor` for records, tree nodes and commits, and `:raw` for blobs.
  """
  @enforce_keys [:codec, :digest]
  defstruct [:codec, :digest]

  @type t :: %__MODULE__{codec: :dag_cbor | :raw, digest: <<_::256>>}

  @codes %{dag_cbor: 0x71, raw: 0x55}
  @codecs Map.new(@codes, fn {k, v} -> {v, k} end)

  @spec of(:dag_cbor | :raw, binary) :: t
  def of(codec, data), do: %__MODULE__{codec: codec, digest: :crypto.hash(:sha256, data)}

  @spec bytes(t) :: binary
  def bytes(%__MODULE__{codec: codec, digest: digest}),
    do: <<1, Map.fetch!(@codes, codec), 0x12, 0x20, digest::binary>>

  @doc "Reads a CID from the start of a binary. Returns `{cid, rest}` or `:error`."
  @spec take(binary) :: {t, binary} | :error
  def take(<<1, code, 0x12, 0x20, digest::binary-32, rest::binary>>) when is_map_key(@codecs, code),
    do: {%__MODULE__{codec: Map.fetch!(@codecs, code), digest: digest}, rest}

  def take(_), do: :error

  @spec from_bytes(binary) :: {:ok, t} | :error
  def from_bytes(bin) do
    case take(bin) do
      {cid, ""} -> {:ok, cid}
      _ -> :error
    end
  end

  @spec encode(t) :: String.t()
  def encode(cid), do: "b" <> Base.encode32(bytes(cid), case: :lower, padding: false)

  @spec decode(String.t()) :: {:ok, t} | :error
  def decode("b" <> text) do
    case Base.decode32(text, case: :lower, padding: false) do
      {:ok, bin} -> from_bytes(bin)
      :error -> :error
    end
  end

  def decode(_), do: :error

  @spec decode!(String.t()) :: t
  def decode!(text) do
    {:ok, cid} = decode(text)
    cid
  end

  defimpl String.Chars do
    def to_string(cid), do: Pds.Cid.encode(cid)
  end

  defimpl Inspect do
    def inspect(cid, _), do: "#Cid<" <> Pds.Cid.encode(cid) <> ">"
  end
end
