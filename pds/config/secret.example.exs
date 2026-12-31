import Config

# Copy this file to config/secret.exs (git ignores it) and set the values for your board.
config :pds,
  # The public host name. Handles are this name or names below it.
  hostname: "pds.example.com",
  # The address that clients use: HTTPS, from the proxy in front of the board.
  public_url: "https://pds.example.com",
  # Set a long random text to permit `com.atproto.server.createAccount`. `nil` stops it.
  invite_code: nil,
  # :web or :plc. A did:plc needs outbound HTTPS, thus also `cacertfile`.
  did_method: :web,
  # A file of trusted certificates on the SD card, for example the Mozilla list.
  cacertfile: nil
