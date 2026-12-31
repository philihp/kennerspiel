import Config

# On a GRiSP 2 board the SD card is at /media/mmcsd-1-0. The internal eMMC is
# /media/mmcsd-0-0 (system A) and /media/mmcsd-0-1 (system B); see grisp_info.erl.
config :pds,
  port: 80,
  data_dir: "/media/mmcsd-1-0/pds"

if File.exists?(Path.join(__DIR__, "secret.exs")), do: import_config("secret.exs")
