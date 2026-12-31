import Config

# On a computer, environment variables can replace the values of the config files:
#
#     PDS_HOSTNAME=pds.example.com PDS_PUBLIC_URL=https://pds.example.com mix run --no-halt
#
# The board has no environment variables: it uses config/prod.exs and config/secret.exs.
text = fn name -> System.get_env(name) end

settings =
  [
    hostname: text.("PDS_HOSTNAME"),
    public_url: text.("PDS_PUBLIC_URL"),
    port: text.("PDS_PORT") && String.to_integer(text.("PDS_PORT")),
    data_dir: text.("PDS_DATA_DIR"),
    invite_code: text.("PDS_INVITE_CODE"),
    did_method: text.("PDS_DID_METHOD") && String.to_existing_atom(text.("PDS_DID_METHOD")),
    cacertfile: text.("PDS_CACERTFILE")
  ]
  |> Enum.reject(fn {_, value} -> is_nil(value) end)

config :pds, settings
