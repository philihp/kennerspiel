import Config

# The public name of this server. Accounts get handles below it.
config :pds,
  hostname: "localhost",
  public_url: "http://localhost:2583",
  port: 2583,
  data_dir: "data",
  # `nil` stops `com.atproto.server.createAccount`. Then only the shell can add accounts.
  invite_code: nil,
  # :web makes `did:web:<handle>`. :plc registers a `did:plc` at `plc_url`.
  did_method: :web,
  plc_url: "https://plc.directory",
  # A file of trusted certificates for outbound HTTPS. `nil` uses the store of the system.
  cacertfile: nil,
  listen: true

import_config "#{config_env()}.exs"
