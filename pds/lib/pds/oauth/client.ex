defmodule Pds.OAuth.Client do
  @moduledoc """
  The metadata of an OAuth client. The client id of an atproto client is the URL of a JSON
  document. A client id `http://localhost` is a program in development on the same computer.

  Only public clients (no client secret, no client key) are supported.
  """
  alias Pds.Json

  @type t :: %{
          id: String.t(),
          name: String.t(),
          redirect_uris: [String.t()],
          scope: [String.t()],
          loopback: boolean
        }

  @spec resolve(term, (String.t() -> Pds.HttpClient.reply())) :: {:ok, t} | {:error, String.t()}
  def resolve("http://localhost" <> rest = id, _get)
      when rest == "" or binary_part(rest, 0, 1) in ["/", "?"] do
    uri = URI.parse(id)
    query = (uri.query || "") |> URI.query_decoder() |> Enum.to_list()
    redirects = for {"redirect_uri", value} <- query, do: value
    scope = for {"scope", value} <- query, do: value

    cond do
      uri.path not in [nil, "/"] ->
        {:error, "a loopback client id has no path"}

      not Enum.all?(redirects, &loopback?/1) ->
        {:error, "a loopback client can only use loopback redirect URIs"}

      true ->
        {:ok,
         %{
           id: id,
           name: "A program on this computer",
           redirect_uris:
             if(redirects == [], do: ["http://127.0.0.1/", "http://[::1]/"], else: redirects),
           scope: scope |> List.first("atproto") |> String.split(),
           loopback: true
         }}
    end
  end

  def resolve("https://" <> _ = id, get) do
    with {:ok, 200, body} <- get.(id),
         {:ok, %{"client_id" => ^id} = document} <- Json.decode(body) do
      check(id, document)
    else
      {:ok, %{}} -> {:error, "the client metadata has a different client_id"}
      {:ok, status, _} -> {:error, "the client metadata gave status #{status}"}
      _ -> {:error, "the client metadata cannot be read"}
    end
  end

  def resolve(_, _), do: {:error, "the client id must be an https URL"}

  defp check(id, document) do
    redirects = Map.get(document, "redirect_uris")
    scope = document |> Map.get("scope", "") |> to_string() |> String.split()

    cond do
      not (is_list(redirects) and redirects != [] and Enum.all?(redirects, &is_binary/1)) ->
        {:error, "the client metadata has no redirect_uris"}

      Map.get(document, "dpop_bound_access_tokens") != true ->
        {:error, "the client must set dpop_bound_access_tokens"}

      Map.get(document, "token_endpoint_auth_method", "none") != "none" ->
        {:error, "only public clients (token_endpoint_auth_method none) are supported"}

      "code" not in Map.get(document, "response_types", ["code"]) ->
        {:error, "the client must use the response type code"}

      "atproto" not in scope ->
        {:error, "the client metadata must have the scope atproto"}

      true ->
        name = document |> Map.get("client_name", id) |> to_string() |> String.slice(0, 80)
        {:ok, %{id: id, name: name, redirect_uris: redirects, scope: scope, loopback: false}}
    end
  end

  defp loopback?(uri),
    do: match?(%URI{scheme: "http", host: host} when host in ["127.0.0.1", "::1"], URI.parse(uri))

  @doc "A redirect URI must be in the metadata. The port of a loopback client is free."
  @spec redirect?(t, term) :: boolean
  def redirect?(%{loopback: true, redirect_uris: uris}, uri) when is_binary(uri),
    do: loopback?(uri) and Enum.any?(uris, &(no_port(&1) == no_port(uri)))

  def redirect?(%{redirect_uris: uris}, uri), do: uri in uris

  defp no_port(uri) do
    parsed = URI.parse(uri)
    {parsed.scheme, parsed.host, parsed.path || "/"}
  end
end
