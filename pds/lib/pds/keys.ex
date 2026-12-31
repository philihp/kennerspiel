defmodule Pds.Keys do
  @moduledoc """
  The signing keys of atproto: ECDSA on the curves P-256 and secp256k1.

  A signature is 64 bytes (`r` then `s`) with `s` in the low half of the curve order.
  The OTP `crypto` application does the curve mathematics, thus no C code of our own
  goes on the board.
  """
  alias Pds.Base58

  @type curve :: :p256 | :k256
  @type t :: %{curve: curve, priv: <<_::256>>, pub: <<_::520>>}

  @curves %{p256: :secp256r1, k256: :secp256k1}
  @orders %{
    p256: 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551,
    k256: 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
  }
  # Multicodec prefixes, as varints: p256-pub is 0x1200, secp256k1-pub is 0xE7.
  @multicodec %{p256: <<0x80, 0x24>>, k256: <<0xE7, 0x01>>}

  @spec generate(curve) :: t
  def generate(curve \\ :p256), do: from_private(curve, :crypto.strong_rand_bytes(32))

  @doc "Makes the key pair of a private key. The private key must be in the range of the curve."
  @spec from_private(curve, binary) :: t
  def from_private(curve, priv) do
    {pub, _} = :crypto.generate_key(:ecdh, Map.fetch!(@curves, curve), priv)
    %{curve: curve, priv: pad(priv), pub: pub}
  end

  defp pad(bin), do: :binary.copy(<<0>>, 32 - byte_size(bin)) <> bin

  @spec sign(t, binary) :: <<_::512>>
  def sign(%{curve: curve, priv: priv}, message) do
    {r, s} =
      :ecdsa
      |> :crypto.sign(:sha256, message, [priv, Map.fetch!(@curves, curve)])
      |> from_der()

    order = Map.fetch!(@orders, curve)
    <<r::256, min(s, order - s)::256>>
  end

  @doc "Checks a 64 byte signature against an uncompressed public key. A high `s` is refused."
  @spec verify(curve, binary, binary, binary) :: boolean
  def verify(curve, pub, message, <<r::256, s::256>>) do
    2 * s <= Map.fetch!(@orders, curve) and
      :crypto.verify(:ecdsa, :sha256, message, to_der(r, s), [pub, Map.fetch!(@curves, curve)])
  end

  def verify(_, _, _, _), do: false

  @doc "A signature check that permits a high `s`, as JWT (ES256) does."
  @spec verify_any_s(curve, binary, binary, binary) :: boolean
  def verify_any_s(curve, pub, message, <<r::256, s::256>>),
    do: :crypto.verify(:ecdsa, :sha256, message, to_der(r, s), [pub, Map.fetch!(@curves, curve)])

  def verify_any_s(_, _, _, _), do: false

  defp from_der(<<0x30, _, 0x02, rl, r::binary-size(rl), 0x02, sl, s::binary-size(sl)>>),
    do: {:binary.decode_unsigned(r), :binary.decode_unsigned(s)}

  defp to_der(r, s) do
    body = der_int(r) <> der_int(s)
    <<0x30, byte_size(body), body::binary>>
  end

  defp der_int(n) do
    bin = :binary.encode_unsigned(n)
    bin = if :binary.first(bin) >= 0x80, do: <<0, bin::binary>>, else: bin
    <<0x02, byte_size(bin), bin::binary>>
  end

  @doc "The compressed form of a public key: 33 bytes."
  @spec compress(binary) :: binary
  def compress(<<4, x::binary-32, y::binary-32>>), do: <<2 + rem(:binary.last(y), 2), x::binary>>

  @doc "The Multikey text of a public key, as a DID document shows it."
  @spec multibase(t | %{curve: curve, pub: binary}) :: String.t()
  def multibase(%{curve: curve, pub: pub}),
    do: "z" <> Base58.encode(Map.fetch!(@multicodec, curve) <> compress(pub))

  @spec did_key(t | %{curve: curve, pub: binary}) :: String.t()
  def did_key(key), do: "did:key:" <> multibase(key)

  @doc "The public key as a JSON Web Key."
  @spec jwk(%{curve: :p256, pub: binary}) :: map
  def jwk(%{curve: :p256, pub: <<4, x::binary-32, y::binary-32>>}),
    do: %{"kty" => "EC", "crv" => "P-256", "x" => b64(x), "y" => b64(y)}

  defp b64(bin), do: Base.url_encode64(bin, padding: false)
end
