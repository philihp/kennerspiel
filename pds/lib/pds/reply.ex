defmodule Pds.Reply do
  @moduledoc "HTTP responses as data: `%{status, headers, body}`."
  alias Pds.Json

  def json(status, value, headers \\ []),
    do: %{
      status: status,
      headers: [{"content-type", "application/json"} | headers],
      body: Json.encode(value)
    }

  def text(status, body),
    do: %{status: status, headers: [{"content-type", "text/plain; charset=utf-8"}], body: body}

  def html(status, body) do
    headers = [
      {"content-type", "text/html; charset=utf-8"},
      {"cache-control", "no-store"},
      {"x-frame-options", "DENY"},
      {"content-security-policy",
       "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"},
      {"referrer-policy", "no-referrer"}
    ]

    %{status: status, headers: headers, body: body}
  end

  def car(body),
    do: %{status: 200, headers: [{"content-type", "application/vnd.ipld.car"}], body: body}

  def redirect(location),
    do: %{status: 303, headers: [{"location", location}, {"cache-control", "no-store"}], body: ""}

  @doc "An XRPC error."
  def error(status, name, message, headers \\ []),
    do: json(status, %{"error" => name, "message" => message}, headers)

  @doc "Changes the error of a function into a response."
  def failure({:error, :no_token}), do: error(401, "AuthMissing", "This request needs a token.")
  def failure({:error, :expired}), do: error(400, "ExpiredToken", "The token is not valid now.")

  def failure({:error, :bad_token}),
    do:
      error(401, "InvalidToken", "The token is not valid.", [
        {"www-authenticate", ~s(DPoP error="invalid_token")}
      ])

  def failure({:error, :use_dpop_nonce}),
    do:
      json(
        401,
        %{"error" => "use_dpop_nonce", "message" => "Send the DPoP proof again with the nonce."},
        [{"www-authenticate", ~s(DPoP error="use_dpop_nonce")}]
      )

  def failure({:error, :forbidden}),
    do: error(403, "Forbidden", "The token is for a different repository.")

  def failure({:error, :scope}),
    do: error(403, "InsufficientScope", "The token does not permit this write.")

  def failure({:error, :bad_body}),
    do: error(400, "InvalidRequest", "The request body is not correct.")

  def failure({:error, :bad_collection}),
    do: error(400, "InvalidRequest", "The collection is not a correct NSID.")

  def failure({:error, :bad_rkey}),
    do: error(400, "InvalidRequest", "The record key is not correct.")

  def failure({:error, :bad_record}),
    do: error(400, "InvalidRequest", "The record is not correct for this collection.")

  def failure({:error, :validate}),
    do: error(400, "InvalidRequest", "This server has no lexicon for the collection.")

  def failure({:error, :bad_swap}),
    do: error(400, "InvalidSwap", "The repository has a different commit.")

  def failure({:error, {:exists, path}}),
    do: error(400, "InvalidRequest", "The record #{path} is in the repository.")

  def failure({:error, {:missing, path}}),
    do: error(400, "InvalidRequest", "The record #{path} is not in the repository.")

  def failure({:error, :no_repo}),
    do: error(400, "RepoNotFound", "This server has no such repository.")

  def failure({:error, :no_record}),
    do: error(400, "RecordNotFound", "The repository has no such record.")

  def failure({:error, :param}),
    do: error(400, "InvalidRequest", "A parameter is absent or not correct.")

  def failure(_), do: error(500, "InternalServerError", "The server could not do this.")
end
