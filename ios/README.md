# Kennerspiel for iOS

A native SwiftUI game client for Ora et Labora on kennerspiel.com. The town is an isometric tile map, and all art is vector data.

## The rule: no game engine in the app

The game engine stays in JavaScript, on the website. The app holds no rules.

- The website replays the commands, checks moves, and gives the state.
- The app writes each move as one text command, the same text that the web client and the move log use, for example `USE LR2`, `BUILD G07 3 1`, `FELL_TREES 1 0`, `COMMIT`. That text is the protocol.
- The app asks the website for the legal next tokens of a move. It does not calculate them.
- The app owns only presentation state: where the monk walks, the wisp, the camera, and the animations (falling trees, the letter from the Cloister Office, the wax seal on new land).

## Where the games are

A game is a thread of records in the atproto accounts of its players. The app has no database and no game server. [docs/atproto-games.md](../docs/atproto-games.md) describes the records and the rules of a thread.

- The first record (`com.kennerspiel.ora.game`) has the `CONFIG` command. It is in the account of the player who made the game.
- Each other record (`com.kennerspiel.ora.move`) has one command and names the record before it: a seat (`SEAT R`), the start (`START`), or a move. It is in the account of the player who wrote it.
- The id of a game in the app is the address (AT-URI) of its first record.

The app writes records directly to the data server (PDS) of the player. It reads the state from the website, because the website has the engine. The website keeps nothing: it reads the public records and replays them.

| Request | Where | Use in the app |
| --- | --- | --- |
| `GET /api/at/games?did=` | website | The hall: the games and the lobbies of the player |
| `GET /api/at/thread?uri=&follow=game` | website | The lobby before the start. After the start, the state that the town shows. |
| `POST /api/at/completions` | website | The move bar and the marks on the land. The app sends the commands of the game and the words of the move so far. |
| `com.atproto.repo.createRecord` | PDS | A new game, a seat, the start, and each move |

The app does not hold a connection open. While a game is on the screen, it reads the game again every 4 seconds.

### The main line, and a take-back

Two records can reply to the same record, thus a game is a tree. The app shows the main line of the game, which the website calculates in the same way for each player (`follow=game`).

**Undo** writes nothing. The game goes back to the record before your last record, and your next move is a second reply to that record. The newer reply takes the place of the older one, until a different player answers one of them. The website shows all the lines of a game.

### Differences from the old server

- The number of players and the mode are in the first record. Choose them in the hall, before **New game**. The lobby cannot change them.
- A seat is a record, and a record stays. A player cannot give a seat up or move to a different seat.
- In a variant that uses the time for its random draws (Robbins), the app adds `#<timestamp>` to each command.

### Sign-in

The player writes the handle of an atproto account (for example a Bluesky handle). The app finds the server of that account and opens its sign-in page in an `ASWebAuthenticationSession`. The app never sees the password.

- The app is a public OAuth client. Its client id is the URL of a file on the website: `/at/ios-client-metadata.json`.
- The redirect is `com.kennerspiel:/oauth`. atproto wants the scheme to be the host of the client id in reverse.
- The sign-in uses PKCE, a pushed authorization request, and DPoP: each request has a proof that is signed with a key of this sign-in.
- The app asks for permission to create game records and move records, and for nothing else.
- The tokens and the key go into the Keychain. The app gets new tokens when the old ones end. The server of the account ends the session of a public client after about 2 weeks; then the player signs in again.

## Layout

`KennerspielKit/` is a Swift package with no UI. It has tests (`swift test`).

| Folder | Contents |
| --- | --- |
| `Server/` | The atproto sign-in and session, the service that reads and writes games, and `GameServing`: what the app asks of the network |
| `Model/` | The data types of the state and of the lobby |
| `Compose/` | The move that the player composes, one token at a time |
| `World/` | The grid, the isometric projection of the tile standard, the camera, and the cells of an estate |
| `Tiles/` | The tile manifest, and the reader of the SVG subset of the tile standard |
| `Scene/` | What to draw for an estate and in which order, which art covers the monk, and which cell a tap chooses |
| `Actors/` | The walk of the monk, the wisp, and the cue for each command |
| `Play/` | The stores of the screens (game, lobby, hall), and the demo service |

`App/` is the SwiftUI app.

| Folder | Contents |
| --- | --- |
| `Session/` | Sign-in, the Keychain, and the place of the player in the app |
| `Scene/` | The tile atlas (SVG to paths) and the two canvases of the town |
| `Screens/` | Title, hall, lobby and game. No navigation bars and no system lists. |
| `HUD/` | The plates over the town: goods, seats, the move bar |
| `Style/` | The Charter colours and the plate buttons |
| `Resources/Tiles/` | The tiles: `tileset.json` and one SVG file for each tile, layer and level of detail |
| `Resources/Demo/` | One made-up estate for the demo town |

`tiles/` is a Node package that makes the placeholder tiles. `project.yml` is the XcodeGen project.

## Tiles

The town follows the isometric tile standard of the project (version 1): a ground diamond of 256 x 128, a rise of 160, a canvas of 256 x 384, and three levels of detail. The app draws one level, which it chooses from the width of a tile on the screen. The art is vector data at each zoom: the app makes paths from the SVG files and draws them in a canvas.

`App/Resources/Tiles/tileset.json` lists each tile. A tile with `"placeholder": true` is a pale model that waits for its final art. Final tiles and placeholders are in the same folder and have the same format, so a final tile replaces a placeholder one file at a time.

```
cd ios/tiles
pnpm install
pnpm test
node src/adopt.js <folder of a tileset release>   # copy final tiles, do not change them
node src/build.js                                 # make a placeholder for each card with no final tile
node src/preview.js 1 preview/sheet.svg           # one sheet with all tiles
```

`src/catalog.json` gives the shape of each placeholder. Land that the player did not buy uses the same tiles through a colour filter (the ink map). The app has no second set of art for it.

## Build

```
cd ios
swift test --package-path KennerspielKit
brew install xcodegen   # one time
xcodegen generate
open Kennerspiel.xcodeproj
```

`KennerspielServer` in `project.yml` is the website: it has the engine, and the file that describes the app as an OAuth client. To use a preview deployment, put its HTTPS address there. The address must answer without a redirect to a different host, and the server of your account must be able to read it. Thus a website on `localhost` cannot do the sign-in.

To sign the app for a device, put your team id in `ios/Local.xcconfig`, then run `xcodegen generate` again:

```
DEVELOPMENT_TEAM = ABCDE12345
```

Git ignores `Local.xcconfig`. Do not put the team id in `project.yml`, because the repository is public.

### Demo mode

The app has a demo town that needs no network and no sign-in. **Look at a town** on the title screen opens it. These launch arguments open it at once:

| Arguments | Screen |
| --- | --- |
| `-demo` | The hall of the demo |
| `-demo -screen game` | The demo town |
| `-demo -screen lobby` | A demo lobby |

## How to play

1. Write the handle of your atproto account, and sign in. The hall shows your games.
2. Choose the number of players and the mode. **New game** writes the game to your account, takes the red seat, and opens the lobby. Send the invite link to the other players: it opens the page of the game on the website, where they can take a seat. A player with this app can paste the link in the hall, **Open** the lobby, and tap a free seat. **Start** starts the game when all the seats are taken.
3. In the town:
   - Tap land: the monk walks there.
   - When the website lists places for the next token (for example where to fell trees or where to build), the land has a red mark. Tap a mark to choose it.
   - Tap a building to start `USE` on it, when the website lists it.
   - Tap the ink map (land that you do not own) to ask for a permit: `BUY_DISTRICT` or `BUY_PLOT`, when the website lists it.
   - Other tokens (verbs, goods, cards) are plates in the move bar. **Send** shows when the command is complete. **Undo** shows when the draft is empty.
   - Drag to move the camera. Pinch to zoom. A tap on the land makes the camera follow the monk again.
   - Tap the shield of a player to look at the estate of that player.

## Not done yet

- Final art for 57 tiles. They are placeholders now.
- Pictures for the goods. The goods are text plates now.
- The Alegreya font is not in the bundle. The app falls back to the serif font of the system.
- The rondel, the list of buildings that are not built, and the scores.
- Ireland in the hall.
- The app does not open from a link (no universal links). Paste the link of a game in the hall.
- The other lines of a game. The app shows only the main line.
