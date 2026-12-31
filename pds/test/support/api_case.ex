defmodule Pds.ApiCase do
  @moduledoc """
  A test case with a store in memory and a clock that the test controls.
  Each request is one second after the request before it.
  """
  use ExUnit.CaseTemplate
  alias Pds.{Api, Json, Jwt, Keys}

  @start 1_798_675_200_000_000
  @config %{
    hostname: "pds.test",
    public_url: "https://pds.test",
    port: 0,
    data_dir: nil,
    invite_code: "invite-code",
    did_method: :web,
    plc_url: "https://plc.test",
    listen: false
  }

  using do
    quote do
      import Pds.ApiCase
    end
  end

  setup do
    start_supervised!({Pds.Store, data_dir: nil})
    Process.put(:clock, @start)
    :ok
  end

  def config, do: @config

  def now do
    Process.put(:clock, Process.get(:clock) + 1_000_000)
  end

  @doc "Moves the clock forward."
  def wait(seconds), do: Process.put(:clock, Process.get(:clock) + seconds * 1_000_000)

  def context(extra \\ %{}) do
    Map.merge(
      %{
        config: @config,
        now: now() || Process.get(:clock),
        rand: &:crypto.strong_rand_bytes/1,
        get: fn _ -> {:error, :no_network} end,
        post: fn _, _ -> {:error, :no_network} end
      },
      extra
    )
  end

  def request(method, path, options \\ []) do
    {body, type} =
      case options[:body] do
        nil -> {"", []}
        %{} = map -> {Json.encode(map), [{"content-type", "application/json"}]}
        text -> {text, [{"content-type", options[:type] || "application/x-www-form-urlencoded"}]}
      end

    request = %{
      method: method,
      path: path,
      query: Enum.map(options[:query] || [], fn {k, v} -> {to_string(k), to_string(v)} end),
      headers: Map.new(type ++ Map.to_list(options[:headers] || %{})),
      body: body,
      host: options[:host] || @config.hostname
    }

    response = Api.call(request, context(options[:context] || %{}))
    headers = Map.new(response.headers)

    json =
      case Json.decode(IO.iodata_to_binary(response.body)) do
        {:ok, value} -> value
        :error -> nil
      end

    %{
      status: response.status,
      headers: headers,
      body: IO.iodata_to_binary(response.body),
      json: json
    }
  end

  def get(path, options \\ []), do: request("GET", path, options)
  def post(path, options \\ []), do: request("POST", path, options)
  def bearer(token), do: %{"authorization" => "Bearer " <> token}

  @doc "Makes an account and a session. Returns `%{did, handle, access, refresh}`."
  def account(name) do
    handle = name <> "." <> @config.hostname
    {:ok, account} = Api.create_account(handle, "password-" <> name, context())

    session =
      post("/xrpc/com.atproto.server.createSession",
        body: %{identifier: handle, password: "password-" <> name}
      ).json

    %{
      did: account.did,
      handle: handle,
      key: account.key,
      access: session["accessJwt"],
      refresh: session["refreshJwt"]
    }
  end

  @doc "A DPoP proof, as a client makes it."
  def dpop(key, method, url, claims \\ %{}) do
    header = %{"typ" => "dpop+jwt", "alg" => "ES256", "jwk" => Keys.jwk(key)}

    claims =
      Map.merge(
        %{
          "jti" => Base.encode16(:crypto.strong_rand_bytes(8)),
          "htm" => method,
          "htu" => url,
          "iat" => div(Process.get(:clock), 1_000_000)
        },
        claims
      )

    input = b64(Json.encode(header)) <> "." <> b64(Json.encode(claims))
    input <> "." <> b64(Keys.sign(key, input))
  end

  def ath(token), do: b64(:crypto.hash(:sha256, token))
  def b64(bin), do: Base.url_encode64(bin, padding: false)
  def claims(token), do: token |> Jwt.parts() |> elem(2)
end
