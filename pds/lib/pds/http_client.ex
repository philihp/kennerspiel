defmodule Pds.HttpClient do
  @moduledoc """
  Outbound HTTPS with the OTP `httpc` client: for client metadata and the PLC directory.

  The server calls only public hosts. A host name that points into a private network is
  refused, because the address of a client comes from a stranger.
  """
  @limit 65_536

  @type reply :: {:ok, status :: pos_integer, body :: binary} | {:error, term}

  @spec get(String.t()) :: reply
  def get(url),
    do: request(:get, url, {String.to_charlist(url), [{~c"accept", ~c"application/json"}]})

  @spec post_json(String.t(), binary) :: reply
  def post_json(url, body),
    do: request(:post, url, {String.to_charlist(url), [], ~c"application/json", body})

  defp request(method, url, request) do
    with :ok <- public?(URI.parse(url)) do
      http = [timeout: 10_000, connect_timeout: 5_000, autoredirect: false, ssl: ssl()]

      case :httpc.request(method, request, http, body_format: :binary) do
        {:ok, {{_, status, _}, _headers, body}} when byte_size(body) <= @limit ->
          {:ok, status, body}

        {:ok, _} ->
          {:error, :too_large}

        {:error, reason} ->
          {:error, reason}
      end
    end
  rescue
    # A board has no certificate store of its own: set `:cacertfile`.
    error -> {:error, error}
  end

  defp ssl do
    certificates =
      case Application.get_env(:pds, :cacertfile) do
        nil -> [cacerts: :public_key.cacerts_get()]
        file -> [cacertfile: String.to_charlist(file)]
      end

    [
      verify: :verify_peer,
      depth: 5,
      customize_hostname_check: [match_fun: :public_key.pkix_verify_hostname_match_fun(:https)]
    ] ++
      certificates
  end

  @doc "`:ok` for an HTTPS URL of a host with a public address."
  @spec public?(URI.t()) :: :ok | {:error, :not_public}
  def public?(%URI{scheme: "https", host: host}) when is_binary(host) do
    with false <- match?({:ok, _}, :inet.parse_address(String.to_charlist(host))),
         true <- String.contains?(host, "."),
         {:ok, address} <- :inet.getaddr(String.to_charlist(host), :inet),
         false <- private?(address) do
      :ok
    else
      _ -> {:error, :not_public}
    end
  end

  def public?(_), do: {:error, :not_public}

  @spec private?(:inet.ip4_address()) :: boolean
  def private?({10, _, _, _}), do: true
  def private?({127, _, _, _}), do: true
  def private?({0, _, _, _}), do: true
  def private?({169, 254, _, _}), do: true
  def private?({172, b, _, _}) when b in 16..31, do: true
  def private?({192, 168, _, _}), do: true
  def private?({100, b, _, _}) when b in 64..127, do: true
  def private?({a, _, _, _}) when a >= 224, do: true
  def private?(_), do: false
end
