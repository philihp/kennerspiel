import Config

# The SD card of a GRiSP 2 board is at /media/mmcsd-0-0.
config :pds,
  port: 80,
  data_dir: "/media/mmcsd-0-0/pds"

if File.exists?(Path.join(__DIR__, "secret.exs")), do: import_config("secret.exs")
