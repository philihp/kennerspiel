defmodule Pds.MixProject do
  use Mix.Project

  # `mix test` on a computer needs Erlang/OTP and Elixir only.
  # `MIX_TARGET=grisp2` adds the board runtime and the build tool.
  def project do
    [
      app: :pds,
      version: "0.1.0",
      elixir: "~> 1.14",
      start_permanent: Mix.env() == :prod,
      elixirc_paths: elixirc_paths(Mix.env()),
      deps: deps(Mix.target()),
      grisp: grisp(),
      releases: releases(Mix.target())
    ]
  end

  def application do
    [
      extra_applications: [:logger, :crypto, :inets, :ssl],
      mod: {Pds.Application, []}
    ]
  end

  defp elixirc_paths(:test), do: ["lib", "test/support"]
  defp elixirc_paths(_), do: ["lib"]

  defp deps(:grisp2),
    do: [{:grisp, "~> 2.13"}, {:mix_grisp, ">= 1.2.1 and < 2.0.0", runtime: false}]

  defp deps(_), do: []

  defp grisp do
    [
      platform: :grisp2,
      otp: [version: "29", jit: true],
      deploy: [destination: System.get_env("GRISP_SD", "/Volumes/GRISP")]
    ]
  end

  defp releases(:grisp2) do
    [
      pds: [
        overwrite: true,
        cookie: "pds",
        include_erts: &MixGrisp.Release.erts/0,
        steps: [&MixGrisp.Release.init/1, :assemble],
        include_executables_for: [],
        # The board starts the VM without the release scripts, thus RELEASE_ROOT is not set
        # and config/runtime.exs (environment variables) cannot run there.
        runtime_config_path: false,
        strip_beams: Mix.env() == :prod
      ]
    ]
  end

  defp releases(_), do: []
end
