# Kennerspiel for iOS

A native SwiftUI game client for Ora et Labora on kennerspiel.com. The town is an isometric tile map, and all art is vector data.

## The rule: no game engine in the app

The game engine stays in JavaScript, on the server. The app holds no rules.

- The server replays the commands, checks moves, and sends the state.
- The app sends each move as one text command, the same text that the web client and the move log use, for example `USE LR2`, `BUILD G07 3 1`, `FELL_TREES 1 0`, `COMMIT`. That text is the protocol.
- The app asks the server for the legal next tokens of a move (`get_legal_moves`). It does not calculate them.
- The app owns only presentation state: where the monk walks, the wisp, the camera, and the animations (falling trees, the letter from the Cloister Office, the wax seal on new land).

## How the app talks to the server

The app uses the MCP endpoint at `/api/mcp` (JSON-RPC over Streamable HTTP), with the same OAuth 2.1 + PKCE sign-in that Claude and ChatGPT use. The server writes to Supabase. The app holds no database key.

| Tool | Use in the app |
| --- | --- |
| `list_my_games` | The hall: the games and the lobbies of the player |
| `create_game` | Make a new instance and take a seat in its lobby |
| `join_game`, `leave_game` | Take a seat, or give a seat up |
| `configure_game` | Change the mode: country, length, solo variant |
| `start_game` | Start the game. The server adds the `START` command. |
| `get_game` (`detail: "full"`) | The lobby before the start. After the start, the state that the town shows. |
| `get_legal_moves` | The move bar and the marks on the land |
| `make_move` | Send a command. The server adds the `#<timestamp>` of the Robbins variants. |
| `undo_move` | Undo my last move |
| `subscribe_events` | Live updates when another player moves |

The engine on the server is the judge of a mode. The lobby shows the modes of the website lobby, and the server refuses a mode that the engine does not accept.

Sign-in registers the app as a public OAuth client with the redirect `com.kennerspiel.app:/oauth` (RFC 8252 private-use scheme), and opens `/authorize` in an `ASWebAuthenticationSession`. The token goes into the Keychain.

## Layout

`KennerspielKit/` is a Swift package with no UI. It has tests (`swift test`).

| Folder | Contents |
| --- | --- |
| `Server/` | The MCP client, the OAuth requests, and `GameServing`: what the app asks of the server |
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

To use a local server, change `KennerspielServer` in `project.yml`.

To sign the app for a device, put your team id in `ios/Local.xcconfig`, then run `xcodegen generate` again:

```
DEVELOPMENT_TEAM = ABCDE12345
```

Git ignores `Local.xcconfig`. Do not put the team id in `project.yml`, because the repository is public.

### Demo mode

The app has a demo town that needs no server and no sign-in. **Look at a town** on the title screen opens it. These launch arguments open it at once:

| Arguments | Screen |
| --- | --- |
| `-demo` | The hall of the demo |
| `-demo -screen game` | The demo town |
| `-demo -screen lobby` | A demo lobby |

## How to play

1. Sign in. The hall shows your games.
2. **New game** makes an instance on the server and opens its lobby. Tap a seat to take it, choose the mode, and send the invite link to the other players. **Start** starts the game.
3. In the town:
   - Tap land: the monk walks there.
   - When the server lists places for the next token (for example where to fell trees or where to build), the land has a red mark. Tap a mark to choose it.
   - Tap a building to start `USE` on it, when the server lists it.
   - Tap the ink map (land that you do not own) to ask for a permit: `BUY_DISTRICT` or `BUY_PLOT`, when the server lists it.
   - Other tokens (verbs, goods, cards) are plates in the move bar. **Send** shows when the command is complete. **Undo** shows when the draft is empty.
   - Drag to move the camera. Pinch to zoom. A tap on the land makes the camera follow the monk again.
   - Tap the shield of a player to look at the estate of that player.

## Not done yet

- Final art for 57 tiles. They are placeholders now.
- Pictures for the goods. The goods are text plates now.
- The Alegreya font is not in the bundle. The app falls back to the serif font of the system.
- The rondel, the list of buildings that are not built, and the scores.
- Ireland in the lobby. The server permits it only with the Ireland flag.
