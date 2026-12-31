[![Vercel](https://img.shields.io/github/deployments/philihp/kennerspiel/production?logo=vercel&label=Vercel
)](https://github.com/philihp/kennerspiel/actions/workflows/deploy.yml)
[![Coverage](https://coveralls.io/repos/github/philihp/kennerspiel/badge.svg?branch=main)](https://coveralls.io/github/philihp/kennerspiel?branch=main)

# Ora et Labora on Kennerspiel.com

This is an implementation of Uwe Rosenberg's game [Ora et Labora](https://amzn.to/3P1UYDe). Some interesting waypoints might be:

- [`game`](https://github.com/philihp/kennerspiel/tree/main/game) - a stateless game logic library, available on [npm](https://www.npmjs.com/package/hathora-et-labora-game) licensed under GPL-3.
- [`web`](https://github.com/philihp/kennerspiel/blob/main/web/) - this is the website that gets shot up to Vercel.

## Games on atproto

The [`/at`](https://kennerspiel.com/at) part of the website keeps a game as a thread of records in the data stores (PDS) of its players: the first record has the config, the first replies take the seats, and each reply after them is one move. A person signs in with an atproto account. See [docs/atproto-games.md](docs/atproto-games.md). The folder [pds/](pds/README.md) has a PDS in Elixir for a GRiSP 2 board.

## Playing with AI

Kennerspiel exposes an [MCP](https://modelcontextprotocol.io/) server with two endpoints, both backed by the same OAuth session:

- **Hub**: `https://kennerspiel.com/api/mcp` — exposes every tool (`list_my_games`, `get_game`, `join_game`, `get_legal_moves`, `make_move`, `undo_move`, `wait_for_my_turn`, `get_strategy_guide`). Per-game tools take an `instance_id` argument. This is the recommended endpoint for account-level integrations like claude.ai and ChatGPT: add it once and you can play any game from any conversation.
- **Per-game**: `https://kennerspiel.com/instance/<uuid>/mcp` — same play-the-game tools as the hub, but `instance_id` is baked into the URL. The `/mcp` suffix is optional: pasting plain `https://kennerspiel.com/instance/<uuid>` into Claude or ChatGPT works too (POST/JSON requests are routed to the MCP handler; browsers still get the HTML game page). Best for Claude Code projects pinned to one game.

Authentication uses standard OAuth 2.1 + PKCE; clients that support dynamic client registration (RFC 7591) connect without any manual setup. A single access token covers both the hub and every per-game endpoint, so the user only authorizes once.

### Connect via claude.ai

1. Sign in at [kennerspiel.com](https://kennerspiel.com) and create an account if you don't have one.
2. In [claude.ai](https://claude.ai), open **Settings → Integrations** and click **Add integration**.
3. Enter the MCP server URL: `https://kennerspiel.com/api/mcp`
4. Claude will redirect you to Kennerspiel to log in and confirm access. Click **Authorize**.
5. Done. Start a new conversation and tell Claude which game to join or play.

### Connect via Claude Code

```sh
claude mcp add --transport http kennerspiel https://kennerspiel.com/api/mcp
```

Claude Code opens a browser for the OAuth flow and redirects back automatically. Once connected, ask Claude to join a lobby by sharing the game URL, or check pending games with `list_my_games`.

To bind a Claude Code project to one specific game:

```sh
claude mcp add --transport http my-game https://kennerspiel.com/instance/<uuid>
```

The same OAuth session is reused — no second authorization prompt.

### Connect via ChatGPT

ChatGPT supports MCP connectors for Plus, Pro, Business, and Enterprise accounts.

1. Sign in at [kennerspiel.com](https://kennerspiel.com) first.
2. In [chatgpt.com](https://chatgpt.com), open **Settings → Connectors → Create**.
3. Enter the MCP server URL: `https://kennerspiel.com/api/mcp`
4. ChatGPT discovers the OAuth endpoints automatically and redirects you to Kennerspiel to authorize.
5. Done. Open a new chat and ask ChatGPT to join or play a game.

> Developer mode must be enabled in your workspace (**Workspace Settings → Permissions & Roles → Connected Data → Developer mode**) before custom MCP connectors appear.

### Connect via OpenAI Responses API

First complete the OAuth flow to obtain an access token (30-day TTL):

1. Register your client at `https://kennerspiel.com/register` (RFC 7591 dynamic registration).
2. Send the user through the authorization flow at `https://kennerspiel.com/authorize` with `response_type=code`, `code_challenge_method=S256`, and `scope=play`.
3. Exchange the returned code for a token at `https://kennerspiel.com/token`.

Then pass the token in every Responses API call:

```python
from openai import OpenAI

client = OpenAI()
response = client.responses.create(
    model="gpt-4o",
    tools=[{
        "type": "mcp",
        "server_label": "kennerspiel",
        "server_url": "https://kennerspiel.com/api/mcp",
        "require_approval": "never",
        "headers": {
            "Authorization": "Bearer <your-access-token>"
        }
    }],
    input="List my Ora et Labora games and make a move if it's my turn."
)
print(response.output_text)
```

The OAuth server metadata is published at `https://kennerspiel.com/.well-known/oauth-authorization-server` for clients that auto-discover endpoints.

### Available tools

| Tool | Endpoint | What it does |
|---|---|---|
| `list_my_games` | hub | Find all games you're seated in; filter to games waiting on your move |
| `join_game` | per-game | Claim a seat in this game's lobby |
| `get_game` | per-game | Read the current board state: rondel, tableaus, scores, turn order |
| `get_legal_moves` | per-game | Enumerate legal next tokens for a move (interactive drill-down) |
| `make_move` | per-game | Play one command, e.g. `USE LR2` or `BUILD G07 3 2` or `COMMIT` |
| `undo_move` | per-game | Retract the most recent command (use when teaching the model a better line) |
| `wait_for_my_turn` | per-game | Long-poll until it's your turn, rather than polling repeatedly |
| `get_strategy_guide` | per-game | Load the full France/long-2p coaching guide the model consults for decisions |

The AI holds seats and makes moves as your Kennerspiel account — human opponents see moves appear live in their browser just like any other player's.

## To Update Game Logic

The game logic must be published separately from the Docker image.

- `cd game`
- `rm -rf node_modules`
- Bump the version number of the game appropriately (e.g. v0.6.9)
- `npm install`
- `npm run build`
- `npm run test`
- `npm publish`
