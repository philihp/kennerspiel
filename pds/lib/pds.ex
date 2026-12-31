defmodule Pds do
  @moduledoc """
  An atproto personal data server (PDS) for a GRiSP 2 board.

  See `README.md` for the structure. The entry points are `Pds.Api.call/2` (all HTTP routes)
  and `Pds.Admin` (the commands for the shell of the board).
  """

  @keys [:hostname, :public_url, :port, :data_dir, :invite_code, :did_method, :plc_url, :listen]

  @doc "The configuration of the application as a map."
  def config, do: Map.new(@keys, &{&1, Application.get_env(:pds, &1)})

  @doc "The context of a request: the configuration, the clock and the outside world."
  def context do
    %{
      config: config(),
      now: System.os_time(:microsecond),
      rand: &:crypto.strong_rand_bytes/1,
      get: &Pds.HttpClient.get/1,
      post: &Pds.HttpClient.post_json/2
    }
  end

  @doc "The handler of the HTTP listener."
  def handle(request), do: Pds.Api.call(request, context())
end
