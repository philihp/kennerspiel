# Kennerspiel for iOS

A native SwiftUI client for Ora et Labora on kennerspiel.com.

## The rule: no game engine in the app

The game engine stays in JavaScript, on the server. The app holds no rules.

- The server replays the commands, checks moves, and sends the state.
- The app sends each move as one text command, the same text that the web client and the move log use, for example `USE LR2`, `BUILD G07 3 1`, `FELL_TREES 1 0`, `COMMIT`. That text is the protocol.
- The app asks the server for the legal next tokens of a move (`get_legal_moves`). It does not calculate them.
- The app owns only presentation state: where the monk walks, the wisp, the camera, and the animations (falling trees, the letter from the Cloister Office, the wax seal on new land).

## How the app talks to the server

The app uses the MCP endpoint that already exists at `/api/mcp` (JSON-RPC over Streamable HTTP), with the same OAuth 2.1 + PKCE sign-in that Claude and ChatGPT use. No new game API is necessary.

| Tool | Use in the app |
| --- | --- |
| `list_my_games` | The list of games |
| `get_game` (`detail: "full"`) | The state that the town shows |
| `get_legal_moves` | The move bar and the marks on the land |
| `make_move` | Send a command. The server adds the `#<timestamp>` of the Robbins variants. |
| `undo_move` | Undo my last move |
| `subscribe_events` | Live updates when another player moves |

Sign-in registers the app as a public OAuth client with the redirect `com.kennerspiel.app:/oauth` (RFC 8252 private-use scheme), and opens `/authorize` in an `ASWebAuthenticationSession`. The token goes into the Keychain.

## Layout

- `KennerspielKit/` - a Swift package with no UI: the MCP client, the OAuth requests, the data types of the state, the move draft, and the town geometry (isometric projection, monk walk, wisp, what changed between two states). It has tests (`swift test`).
- `App/` - the SwiftUI app: sign in, the list of games, and the game screen (the town in the Charter map look, the resource plates, the move bar).
- `project.yml` - the XcodeGen project.

## Build

```
cd ios
swift test --package-path KennerspielKit
brew install xcodegen   # one time
xcodegen generate
open Kennerspiel.xcodeproj
```

## How to play on the town

- Tap land: the monk walks there.
- When the server lists places for the next token (for example where to fell trees or where to build), the land has a red mark. Tap a mark to choose it.
- Tap a building to start `USE` on it, when the server lists it.
- Tap the ink map (land that you do not own) to ask for a permit: `BUY_DISTRICT` or `BUY_PLOT`, when the server lists it.
- Other tokens (verbs, resources) are plates in the move bar. **Send** shows when the command is complete.
- Press and hold the move bar to undo your last move.

## Not done yet

- Card art for the buildings. Now a building is a block with its card code.
- The Alegreya font is not in the bundle. The app falls back to the system font.
- Game setup (lobby, seats, start). Use the website for that.
- The rondel and the other players' towns.
