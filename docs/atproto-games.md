# Games on atproto

The `/at` part of the website keeps a game in the data stores (PDS) of its players, not in the database of the website.
A person signs in with an atproto account (for example, a Bluesky account). The website has no table for these games.

## The records

A game is a thread of records. The schemas are in [`lexicons/`](../lexicons/com/kennerspiel).

| Record                     | Where                                    | Contents                                                          |
| -------------------------- | ---------------------------------------- | ----------------------------------------------------------------- |
| `com.kennerspiel.game` | The repo of the person who made the game | `command`: the `CONFIG` command. `rules`. `createdAt`.            |
| `com.kennerspiel.move` | The repo of the person who replies       | `command`: one command. `reply`: `{ root, parent }`. `createdAt`. |

`reply` has the same shape as the reply of a Bluesky post. `root` is the game record. `parent` is the record before this
one. Each of them is a strong reference: the AT-URI and the CID of the record.

The line of records from the game record to a reply is one line of the game:

1. `CONFIG 2 france long` (the game record)
2. `SEAT R`, `SEAT B` (one reply for each seat; the account that writes the reply gets the seat)
3. `START 23640 R B` (a reply by a player with a seat; the colors are in the sequence in which the seats were taken)
4. `FELL_TREES 1 0`, `COMMIT`, `USE LR1`, ... (one reply for each command of the game engine)

`rules` is the rules module and its version, `kennerspiel/<module>@<version>`, for example `kennerspiel/ora@0.22.0`.
The module `ora` is the npm package `@kennerspiel/ora` (before 0.22.0 it was `hathora-et-labora-game`). The client
writes it when it makes the game, from `GET /api/at/rules`, and it does not change. A change to the rules must not
change a game that started before it. A game record with no `rules` (made before 2026-12-31) uses `kennerspiel/ora@0.22.0`.
The website replays each game with the engine of its rules: each published version is a dependency with an npm alias
(`"kennerspiel-ora-0.22.0": "npm:@kennerspiel/ora@0.22.0"`), listed in
[`web/src/atproto/engines.ts`](../web/src/atproto/engines.ts). A published version always wins over the code in `game/`,
which is used only for a current version that is not on npm yet. A game whose rules the website does not have is refused
at its first record. To add a version after a release: add its alias to `web/package.json` and to `PUBLISHED` in
`engines.ts`.

A reply to an earlier record starts a second line. Thus a game is a tree, and each leaf is a different end of the game.

## The address of a record

The path of a page is the AT-URI of a record, with `/at/` in place of `at://`:

```
at://did:plc:abc/com.kennerspiel.move/3n5uaov5b422w
https://kennerspiel.com/at/did:plc:abc/com.kennerspiel.move/3n5uaov5b422w
```

The page shows the state of the game at that record. If the record has replies, the page shows a link to the newest
record, and a list of the lines when there is more than one line.

## The rules

A PDS does not examine the records. Each reader is the judge: the reader replays the line from the game record, and
stops at the first record that breaks a rule. The page then shows the game before that record, and the reason.
The rules are in [`web/src/atproto/thread.ts`](../web/src/atproto/thread.ts):

- The first record must be a legal `CONFIG` command.
- `reply.root` and `reply.parent` must be the first and the last record of the line (AT-URI and CID).
- A seat must be a free color, and there must be a free seat.
- Only a player with a seat can start the game, and only when all the seats are taken.
- Only the account whose turn it is can make a move. The game engine must accept the command.
- In a variant with random draws (Robbins), a command must end with its time: `USE LR1 #2026-12-30T08:13:01Z`.

## How the website reads a game

1. From a record to the game record: each reply names its parent, thus this needs no index.
   One `com.atproto.repo.getRecord` request, then `listRecords` to get the older records of the same repo in one page.
2. The replies to a record: no PDS knows them, because they are in other repos. The website asks an index of the
   network, [Constellation](https://constellation.microcosm.blue), for the records that point to the game record.
   It also reads the newest moves in the repos of the accounts that it knows are in the game.
3. New records: a live stream of the network ([Jetstream](https://github.com/bluesky-social/jetstream)), and a poll
   of step 2 every 15 seconds while the page is visible.

All reads are public and need no account. A write goes directly from the browser to the PDS of the person.

## Sign-in

The website is a public OAuth client ([`@atproto/oauth-client-browser`](https://www.npmjs.com/package/@atproto/oauth-client-browser)).
Its description is at `/at/client-metadata.json`, and its callback is `/at/callback`. The tokens stay in the browser.

The website asks for these permissions only:

```
atproto repo:com.kennerspiel.game?action=create repo:com.kennerspiel.move?action=create
```

It cannot read or write posts, follows or messages, and it cannot delete or change a record.

The sign-in form resolves a handle with a route of this website (`/xrpc/com.atproto.identity.resolveHandle`), so that
a handle does not go to a server of a third party.

## The routes for a client with no game engine

The iOS app has no copy of the game engine. It writes its records directly to the PDS of the player, and it reads
the state of a game from these routes. The routes keep nothing: they read the public records from the network, and
replay them.
[ios/README.md](../ios/README.md) tells how the app uses them.

## A PDS of our own

[pds/](../pds/README.md) is a PDS in Elixir for a GRiSP 2 board. Accounts on it can play as accounts on any other
PDS: the website and the app find the PDS of an account from its DID document.

```
GET  /api/at/thread?uri=<AT-URI>&partial=<first words of a command>&follow=1
GET  /api/at/games?did=<DID>
POST /api/at/completions   { "commands": [...], "partial": [...], "rules": "kennerspiel/ora@0.22.0" }
GET  /api/at/rules         the version of the game engine for a new game record
GET  /at/ios-client-metadata.json
```

`/api/at/thread` gives the state of the game at one record. With `follow=1`, it gives the state at the end of the
longest line that goes through the record. With `follow=game`, it gives the state at the end of the main line of the
game. The iOS app shows only the main line.

The main line is the same for all the players. It starts at the first record. At a record with more than one reply:

- A reply that a different account answered stands. If there is more than one such reply, the reply with the
  longest line stands.
- If no reply was answered, the newest reply stands: the player took back the older replies.

Thus a player can take back a move until a different player replies to it.

| Field                                                   | Contents                                                                                                         |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `root`, `tip`                                           | The strong references for `reply.root` and `reply.parent` of the next record.                                    |
| `parent`                                                | The record before `tip`. A reply to it starts a different line (a step back).                                    |
| `phase`                                                 | `lobby`, `playing` or `finished`.                                                                                |
| `config`, `seats`, `commands`                           | The setup, the seats (`color`, `did`) and the commands of this line.                                             |
| `movers`, `active_color`                                | The DIDs of the accounts that can make the next move, and the color whose turn it is.                            |
| `lobby`                                                 | Before the start: `free_colors`, `seat_commands`, `can_start` (DIDs) and `start_command`.                        |
| `state`, `score`                                        | The state of the game engine at this record (the same shape as `get_game` with detail `full` of the MCP server). |
| `partial`, `completions`, `partial_is_complete_command` | The words that can come next in a command (the same as `get_legal_moves`).                                       |
| `uses_timestamps`                                       | If true, the client must put ` #<ISO 8601 time>` at the end of each command.                                     |
| `refused`                                               | The record that broke a rule, and the reason.                                                                    |
| `replies`, `tips`                                       | The replies to `tip`, and the ends of the lines that go through it.                                              |

`/api/at/games` gives the games that have a record in the repo of an account. Each game is at the end of its main
line.

`/api/at/completions` gives the words that can come next in a command, after a list of commands. It reads nothing
from the network, thus a client can ask for each word while the player composes a command.

`/at/ios-client-metadata.json` is the description of the iOS app as a native OAuth client. Its callback is the name
of the host in reverse: `com.kennerspiel:/oauth`.

## Settings

All settings are optional. The defaults are the public services.

| Variable                              | Default                                | Use                                                               |
| ------------------------------------- | -------------------------------------- | ----------------------------------------------------------------- |
| `NEXT_PUBLIC_ATPROTO_PLC`             | `https://plc.directory`                | The directory of `did:plc` identities.                            |
| `NEXT_PUBLIC_ATPROTO_INDEX`           | `https://constellation.microcosm.blue` | The index of replies. An empty value turns it off.                |
| `NEXT_PUBLIC_ATPROTO_STREAM`          | `wss://jetstream.us-east.bsky.network` | The live stream. An empty value turns it off.                     |
| `NEXT_PUBLIC_ATPROTO_HANDLE_RESOLVER` | this website                           | Where the sign-in form resolves a handle.                         |
| `NEXT_PUBLIC_ATPROTO_ALLOW_HTTP`      | `false`                                | `true` for a test PDS with no TLS on the computer of a developer. |

## A local test network

`@atproto/dev-env` starts a PDS and a PLC directory on one computer:

```js
import { TestNetworkNoAppView } from '@atproto/dev-env'
const network = await TestNetworkNoAppView.create({
  pds: { port: 2583, hostname: 'localhost' },
  plc: { port: 2582 },
})
await network.getSeedClient().createAccount('alice', {
  handle: 'alice.test',
  email: 'alice@test.com',
  password: 'alice-pass',
})
```

Then start the website on the loopback address, with the settings of that network:

```sh
NEXT_PUBLIC_ATPROTO_PLC=http://localhost:2582 \
NEXT_PUBLIC_ATPROTO_HANDLE_RESOLVER=http://localhost:2583 \
NEXT_PUBLIC_ATPROTO_INDEX= NEXT_PUBLIC_ATPROTO_STREAM= \
NEXT_PUBLIC_ATPROTO_ALLOW_HTTP=true \
npx next dev -H 127.0.0.1 -p 3000
```

With no index, a reader finds only the replies of the accounts that are on the line that the reader opened.

## Limits

- All games are public: all records in a PDS are public. Private data in atproto is in development.
- There is no list of open games. A person gives the address of a game to the other players.
- A person can delete or change their own records in their PDS. A changed record has a new CID, thus the replies to
  it no longer point to it, and the line ends before the changed record.
- A PDS is trusted to give the correct record for an address. The website does not examine the signatures of a repo.
- The seed of `START` and the times of commands come from the client of a player.
- If the index is not available, a reader finds only the replies of the accounts that it knows.
