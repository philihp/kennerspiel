defmodule Pds.Application do
  @moduledoc false
  use Application

  @impl true
  def start(_type, _args) do
    config = Pds.config()

    children =
      if config.listen,
        do: [
          {Pds.Store, data_dir: config.data_dir},
          {Pds.Http, port: config.port, handler: &Pds.handle/1}
        ],
        else: []

    Supervisor.start_link(children, strategy: :rest_for_one, name: Pds.Supervisor)
  end
end
