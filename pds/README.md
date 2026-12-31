# pds

An [atproto](https://atproto.com) personal data server (PDS) in Elixir, made to run on a
[GRiSP 2](https://www.grisp.org) board. It is the data store for the games of the `/at`
section of the website and of the iOS app: the players sign in with an account on this
server, and each game is a tree of records in their repositories
(see [docs/atproto-games.md](../docs/atproto-games.md)).

A GRiSP 2 board runs the Erlang VM directly on RTEMS. It has no Linux, no operating system
processes and no package manager, and C code needs a cross build. Thus this project has **no
dependency other than Erlang/OTP**: all formats, the storage and the HTTP server are Elixir
code in this folder. Only the build for the board adds the `grisp` runtime and the
`mix_grisp` tool.

## Status

| Part                                                                   | Status                                    |
| ---------------------------------------------------------------------- | ----------------------------------------- |
| Repository: DAG-CBOR, CID, TID, Merkle Search Tree, CAR, signed commit | Tested. The reference libraries accept it |
| Storage: append-only files, safe after a power cut                     | Tested on a computer                      |
| Routes `com.atproto.repo`, `sync`, `server`, `identity`                | Tested with the official client           |
| OAuth sign-in: PAR, PKCE, DPoP, public clients                         | Tested with the official client           |
| Event stream `subscribeRepos` (WebSocket) with proof blocks            | Tested with the reference libraries       |
| Build for the board with `mix_grisp` (`mix grisp.deploy`)              | Release builds (19 MB). Not run on a board |
| A relay that reads this server; the website and the iOS app against it | **Not tested**                            |

The tests pass with no warnings on Elixir 1.20.5 / Erlang/OTP 29.2.1 (the versions of the
board) and on Elixir 1.14 / Erlang/OTP 24.

## Run on a computer

```sh
cd pds
mix test                      # 56 tests, no network, no dependencies
iex -S mix                    # the server on http://localhost:2583, data in pds/data
```

In the shell:

```elixir
Pds.Admin.create_account("alice.localhost", "a long password")
Pds.Admin.accounts()
```

Environment variables can replace the settings (see `config/runtime.exs`):
`PDS_HOSTNAME`, `PDS_PUBLIC_URL`, `PDS_PORT`, `PDS_DATA_DIR`, `PDS_INVITE_CODE`,
`PDS_DID_METHOD`, `PDS_CACERTFILE`.

### Tests against the reference implementation

`interop/` holds two Node.js programs that use the official TypeScript packages
(`@atproto/repo`, `@atproto/api`, `@atproto/oauth-client-node`, `@did-plc/lib`).

```sh
cd interop && npm install && cd ..
mix test --include interop
```

- `check.mjs` reads repositories that this code wrote: it checks the signatures, the tree
  and the proof blocks of an event.
- `e2e.mjs` uses a running server as a client does: an account with a `did:plc`, a password
  session, records, the export, the event stream and a full OAuth sign-in.

## Build for the board

These steps ran on Ubuntu 24.04 (x86_64) on 2026-12-31, with `GRISP_SD` set to an empty
local folder in place of an SD card. They were not run on a board.

1. Install Erlang/OTP 29 and Elixir 1.20 on the computer. The versions used were OTP 29.2.1
   and Elixir 1.20.5 (`v1.20.5-otp-29`), the builds from `builds.hex.pm`. Then:
   `mix local.hex --force && mix local.rebar --force`.
   `mix_grisp` does not use the OTP of the computer for the board: it downloads a pre-built
   OTP 29.2 for RTEMS on ARM (kept in `~/.cache/grisp`, about 300 MB after extraction).
2. The board files are in `grisp/grisp2/common/deploy/files/`. They come from
   `mix grisp.new --no-interactive` of `grisp_new` 1.1.1, with `hostname=pds`.
   `grisp.ini.mustache` holds the start command of the VM and the network settings (DHCP).
   For Wi-Fi, add the lines `wlan=enable` and `wpa=wpa_supplicant.conf` to its `[network]`
   section (this is what `mix grisp.new` writes when you ask for Wi-Fi), and put
   `wpa_supplicant.conf` next to it (git ignores this file).
3. Copy `config/secret.example.exs` to `config/secret.exs` and set the host name and the
   public URL.
4. Build and write the SD card (FAT32):

   ```sh
   export MIX_TARGET=grisp2 MIX_ENV=prod
   mix deps.get
   GRISP_SD=/Volumes/GRISP mix grisp.deploy
   ```

   The card then holds `grisp.ini`, `erl_inetrc`, `loader/`, `etc/` and the release in `pds/`.
5. Put the card in the board and open the serial console. The console is an `iex` shell.
   Make the first account with `Pds.Admin.create_account/2`.

The data is on the SD card in `/media/mmcsd-1-0/pds` (`data_dir` in `config/prod.exs`).
On a GRiSP 2, `/media/mmcsd-1-0` is the SD card; `/media/mmcsd-0-0` and `/media/mmcsd-0-1`
are the two system partitions of the internal eMMC (see `grisp_info.erl` in the `grisp`
package).

The board release has no `config/runtime.exs` (`runtime_config_path: false` in `mix.exs`):
the board starts the VM without the release scripts, thus `RELEASE_ROOT` is not set, and
the board has no environment variables. Put the settings for the board in
`config/prod.exs` and `config/secret.exs`.

`mix.lock` pins the board dependencies (`grisp` 2.13.1, `mix_grisp` 1.2.1,
`grisp_tools` 2.12.2). `mix deps.get` reports a security advisory for `hackney` and a
retired `erlexec`: both are dependencies of the build tool on the computer, not of the
release on the board.

### What the board needs around it

- **HTTPS.** atproto clients use HTTPS only. The server speaks plain HTTP on port 80, thus
  put a proxy with a certificate in front of it (for example a tunnel or a reverse proxy on
  the router). The proxy must pass the `Host` header and WebSocket connections.
- **DNS.** The host name of the server, and each handle below it, must point to the proxy.
  A wildcard record (`*.pds.example.com`) is sufficient, with a certificate for it.
- **The correct time.** Record keys, tokens and DPoP proofs use the clock. A token check
  fails when the clock of the board is more than 5 minutes wrong.
- **A list of trusted certificates** (`cacertfile`), when the board makes outbound HTTPS
  calls: for the metadata of an OAuth client (the website, the iOS app), for a `did:plc`
  and for `Pds.Admin.request_crawl/1`. The board has no list of its own.
- **A relay.** The website finds the replies of a game through Constellation, which reads
  the relays. After the server is public, run `Pds.Admin.request_crawl("bsky.network")`
  one time.

## Structure

All of the logic is pure functions. Two processes have state: `Pds.Store` (the files) and
`Pds.Http` (the sockets).

| Module                              | Function                                                                                |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| `Pds.Cbor`, `Pds.Cid`, `Pds.Varint` | DAG-CBOR and content identifiers                                                        |
| `Pds.Tid`, `Pds.Base58`, `Pds.Keys` | Record keys, `did:key`, ECDSA (P-256, secp256k1) with OTP `crypto`                      |
| `Pds.Mst`                           | The Merkle Search Tree: get, list, put, delete, proofs                                  |
| `Pds.Car`, `Pds.Repo`               | CAR files; writes to a repository and the signed commit                                 |
| `Pds.Log`                           | An append-only file of frames with a CRC                                                |
| `Pds.State`                         | Accounts, repository heads and sessions as the result of all events                     |
| `Pds.Store`                         | The process that owns `blocks.log` and `events.log`, and the list of stream subscribers |
| `Pds.Accounts`, `Pds.Did`           | Accounts, passwords, DID documents, the first operation of a `did:plc`                  |
| `Pds.Records`                       | Reads and writes of records                                                             |
| `Pds.Jwt`, `Pds.Dpop`, `Pds.Auth`   | Tokens, DPoP proofs, scopes                                                             |
| `Pds.Sessions`, `Pds.OAuth`         | Session tokens; the OAuth authorization server and its sign-in page                     |
| `Pds.Api`                           | All HTTP routes: `request -> response`                                                  |
| `Pds.Http`, `Pds.Http.WebSocket`    | The HTTP/1.1 listener on `gen_tcp`; the WebSocket of the event stream                   |
| `Pds.HttpClient`                    | Outbound HTTPS with OTP `httpc`, to public hosts only                                   |
| `Pds.Admin`                         | Commands for the shell of the board                                                     |

### Storage

- `blocks.log` holds each block (record, tree node, commit) one time, with its CID.
- `events.log` holds one frame for each transaction: the changes to the state and the
  frames of the event stream.

Each frame has a length and a CRC. At the start, the server reads the two files and makes
its index in memory. A frame that is not complete (the power went off during the write) is
cut, and the server starts with the state before that transaction.

### Accounts and DIDs

- `did_method: :web` makes `did:web:<handle>`. The server gives the DID document at
  `https://<handle>/.well-known/did.json`. This needs no outbound call, but a `did:web`
  cannot move to a different server or a different name.
- `did_method: :plc` makes a `did:plc` and sends its first operation to the PLC directory.

The signing keys are P-256.

## Limits

- No blobs (images), no email, no change of handle or password, no move of an account to
  or from this server.
- No proxy to other services (`atproto-proxy`): the Bluesky app cannot use an account on
  this server. Clients that read and write records can, as the games do.
- No check of records against lexicons: `validationStatus` is `unknown`.
- OAuth: public clients only (no client keys), and no record of used DPoP proofs.
- `com.atproto.identity.resolveHandle` knows the handles of this server only.
- No limit on the rate of password attempts.
- The signing keys and the password hashes are on the SD card, not encrypted.
- The files only grow: blocks of deleted records and old stream events stay.
- One process writes all repositories. This is sufficient for games, not for a large
  server.
