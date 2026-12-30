import { NextRequest, NextResponse } from 'next/server'
import { isNil, map, reject, take } from 'ramda'
import { readGame } from '@/atproto/game'
import { GameEntry, gamesIn } from '@/atproto/games'
import { isDid } from '@/atproto/handle'
import { listing, Listing } from '@/atproto/view'
import { nowInSeconds } from '@/mcp/engine'
import { failure, headers, newSeed, reader } from '../network'

// GET /api/at/games?did=<DID of an account>
//
// The games that have a record in the repo of the account, the newest first. Each game is at the end of its
// longest line from the first record, thus all the players of a game get the same line.
// A game that cannot be read is left out.

const MAX_GAMES = 12

export const GET = async (request: NextRequest) => {
  const did = request.nextUrl.searchParams.get('did') ?? ''
  if (!isDid(did)) return failure(400, 'InvalidRequest', 'The parameter did must be a did:plc or a did:web.')
  const { source, links } = reader()
  const entries = await gamesIn(source, did).catch(() => undefined)
  if (entries === undefined) return failure(404, 'RepoNotFound', 'The repo of this account cannot be read.')
  const options = { seed: newSeed(), seconds: nowInSeconds() }
  const read = readGame(source, links)
  const found = await Promise.all(
    map(
      ({ root, latest }: GameEntry) =>
        read(latest.uri)
          .then((tree) => listing(tree, root, did, options))
          .catch(() => undefined),
      take(MAX_GAMES, entries)
    )
  )
  return NextResponse.json({ games: reject(isNil, found) as Listing[] }, { headers })
}
