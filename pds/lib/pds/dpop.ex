defmodule Pds.Dpop do
  @moduledoc """
  DPoP (RFC 9449): the client shows with each request that it has the key of its token.

  The nonce is a function of the server secret and the time, thus the server keeps no list
  of nonces. A nonce is good for its 5 minute window and the window after it.
  """
  alias Pds.Jwt

  @window 300

  @spec nonce(binary, integer) :: String.t()
  def nonce(secret, seconds) do
    :hmac
    |> :crypto.mac(:sha256, secret, <<"dpop-nonce", div(seconds, @window)::64>>)
    |> binary_part(0, 16)
    |> Base.url_encode64(padding: false)
  end

  defp nonce?(secret, nonce, seconds),
    do: nonce in [nonce(secret, seconds), nonce(secret, seconds - @window)]

  @doc """
  Checks a proof. `expect` has `:method`, `:url`, `:seconds`, `:secret` and, for a request
  with an access token, `:token`. Returns the thumbprint of the key of the client.
  """
  @spec verify(term, map) :: {:ok, String.t()} | {:error, :use_dpop_nonce | :invalid_dpop_proof}
  def verify(proof, %{method: method, url: url, seconds: seconds, secret: secret} = expect) do
    with {:ok, %{"typ" => "dpop+jwt", "jwk" => jwk}, claims} <- Jwt.verify_embedded(proof),
         %{"htm" => ^method, "htu" => htu, "iat" => iat, "jti" => jti}
         when is_binary(jti) and is_integer(iat) <- claims,
         true <- same_url?(htu, url),
         true <- abs(seconds - iat) <= @window,
         true <- token?(claims, Map.get(expect, :token)) do
      if nonce?(secret, Map.get(claims, "nonce"), seconds),
        do: {:ok, Jwt.thumbprint(jwk)},
        else: {:error, :use_dpop_nonce}
    else
      _ -> {:error, :invalid_dpop_proof}
    end
  end

  defp token?(_claims, nil), do: true

  defp token?(claims, token),
    do: Map.get(claims, "ath") == Base.url_encode64(:crypto.hash(:sha256, token), padding: false)

  # `htu` has no query and no fragment. The host name has no case.
  defp same_url?(htu, url) when is_binary(htu), do: strip(htu) == strip(url)
  defp same_url?(_, _), do: false

  defp strip(url) do
    uri = URI.parse(url)
    {uri.scheme, String.downcase(uri.host || ""), uri.port, uri.path || "/"}
  end
end
