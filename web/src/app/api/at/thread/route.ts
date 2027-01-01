import { NextRequest, NextResponse } from 'next/server'
import { readGame } from '@/atproto/game'
import { parseAtUri } from '@/atproto/records'
import { view } from '@/atproto/view'
import { nowInSeconds, tokenize } from '@/mcp/engine'
import { failure, headers, newSeed, reader } from '../network'

// GET /api/at/thread?uri=<AT-URI of a game record>&partial=<first words of a command>&follow=1
//
// The state of the game at one record, for a client that has no copy of the game engine (the iOS app).
// With follow=1, the state at the end of the longest line that goes through the record.
// With follow=game, the state at the end of the main line of the game, which is the same for all the players.
// The client writes its moves directly to the PDS of the player.

const FOLLOW: Partial<Record<string, 'replies' | 'game'>> = { '1': 'replies', replies: 'replies', game: 'game' }

export const GET = async (request: NextRequest) => {
  const params = request.nextUrl.searchParams
  const uri = params.get('uri') ?? ''
  if (parseAtUri(uri) === undefined)
    return failure(400, 'InvalidRequest', 'The parameter uri must be the AT-URI of a game record.')
  const { source, links } = reader()
  const tree = await readGame(source, links)(uri).catch(() => undefined)
  const found =
    tree &&
    view(tree, uri, {
      partial: tokenize(params.get('partial') ?? ''),
      follow: FOLLOW[params.get('follow') ?? ''],
      seed: newSeed(),
      seconds: nowInSeconds(),
    })
  return found === undefined
    ? failure(404, 'RecordNotFound', 'The record, or a record before it, cannot be read from the network.')
    : NextResponse.json(found, { headers })
}
