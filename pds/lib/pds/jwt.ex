defmodule Pds.Jwt do
  @moduledoc """
  JSON Web Tokens.

  The tokens of this server use HS256 with the secret of the server, because the server that
  makes a token is also the server that reads it. DPoP proofs of clients use ES256.
  """
  alias Pds.{Json, Keys}

  defp b64(bin), do: Base.url_encode64(bin, padding: false)
  defp unb64(text), do: Base.url_decode64(text, padding: false)

  @spec sign(map, binary, String.t()) :: String.t()
  def sign(claims, secret, typ) do
    input = b64(Json.encode(%{"alg" => "HS256", "typ" => typ})) <> "." <> b64(Json.encode(claims))
    input <> "." <> b64(:crypto.mac(:hmac, :sha256, secret, input))
  end

  @doc "The parts of a token, with no check of the signature."
  @spec parts(term) ::
          {:ok, header :: map, claims :: map, input :: binary, signature :: binary} | :error
  def parts(token) when is_binary(token) do
    with [h, c, s] <- String.split(token, "."),
         {:ok, header} <- json(h),
         {:ok, claims} <- json(c),
         {:ok, signature} <- unb64(s) do
      {:ok, header, claims, h <> "." <> c, signature}
    else
      _ -> :error
    end
  end

  def parts(_), do: :error

  defp json(text) do
    with {:ok, bin} <- unb64(text),
         {:ok, %{} = map} <- Json.decode(bin),
         do: {:ok, map},
         else: (_ -> :error)
  end

  @doc "Checks an HS256 token of this server. Returns the claims when the type is `typ`."
  @spec verify(term, binary, String.t()) :: {:ok, map} | :error
  def verify(token, secret, typ) do
    with {:ok, %{"alg" => "HS256", "typ" => ^typ}, claims, input, signature} <- parts(token),
         true <- :crypto.hash_equals(:crypto.mac(:hmac, :sha256, secret, input), pad(signature)) do
      {:ok, claims}
    else
      _ -> :error
    end
  end

  # `hash_equals/2` needs two binaries of the same size.
  defp pad(signature) when byte_size(signature) == 32, do: signature
  defp pad(_), do: <<0::256>>

  @doc "Checks an ES256 token against the P-256 key in its header. Returns header and claims."
  @spec verify_embedded(term) :: {:ok, map, map} | :error
  def verify_embedded(token) do
    with {:ok, %{"alg" => "ES256", "jwk" => jwk} = header, claims, input, signature} <-
           parts(token),
         {:ok, pub} <- public_key(jwk),
         true <- Keys.verify_any_s(:p256, pub, input, signature) do
      {:ok, header, claims}
    else
      _ -> :error
    end
  end

  defp public_key(%{"kty" => "EC", "crv" => "P-256", "x" => x, "y" => y} = jwk)
       when not is_map_key(jwk, "d") do
    with {:ok, <<x::binary-32>>} <- unb64(x),
         {:ok, <<y::binary-32>>} <- unb64(y),
         do: {:ok, <<4, x::binary, y::binary>>},
         else: (_ -> :error)
  end

  defp public_key(_), do: :error

  @doc "The RFC 7638 thumbprint of a P-256 key."
  @spec thumbprint(map) :: String.t()
  def thumbprint(%{"crv" => crv, "kty" => kty, "x" => x, "y" => y}),
    do: b64(:crypto.hash(:sha256, Json.encode(%{"crv" => crv, "kty" => kty, "x" => x, "y" => y})))
end
