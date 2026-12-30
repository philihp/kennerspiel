import { NextRequest, NextResponse } from 'next/server'
import { backlinks } from '@/atproto/backlinks'
import { ALLOW_HTTP, INDEX_URL, PLC_URL } from '@/atproto/env'
import { readGame } from '@/atproto/game'
import { isPublicUrl } from '@/atproto/guard'
import { parseAtUri } from '@/atproto/records'
import { createSource, httpJson } from '@/atproto/source'
import { view } from '@/atproto/view'
import { nowInSeconds, tokenize } from '@/mcp/engine'

// GET /api/at/thread?uri=<AT-URI of a game record>&partial=<first words of a command>
//
// The state of the game at one record, for a client that has no copy of the game engine (the iOS app).
// The route keeps nothing: it reads the public records of the game from the network, and replays them.
// The client writes its moves directly to the PDS of the player.

const TIMEOUT_MS = 8000
const MAX_SEED = 100000

// a test network on the computer of a developer has no TLS and no domain names
const reads = (url: string): boolean => ALLOW_HTTP || isPublicUrl(url)

const guarded: typeof fetch = (url, init) =>
  reads(String(url))
    ? fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
    : Promise.reject(new Error(`${String(url)} is not a public address`))

const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }

const failure = (status: number, error: string, message: string) =>
  NextResponse.json({ error, message }, { status, headers })

export const GET = async (request: NextRequest) => {
  const uri = request.nextUrl.searchParams.get('uri') ?? ''
  if (parseAtUri(uri) === undefined)
    return failure(400, 'InvalidRequest', 'The parameter uri must be the AT-URI of a game record.')
  const http = httpJson(guarded)
  const tree = await readGame(
    createSource({ http, plc: PLC_URL }),
    INDEX_URL ? backlinks(http, INDEX_URL) : undefined
  )(uri).catch(() => undefined)
  const found =
    tree &&
    view(tree, uri, {
      partial: tokenize(request.nextUrl.searchParams.get('partial') ?? ''),
      seed: Math.floor(Math.random() * MAX_SEED),
      seconds: nowInSeconds(),
    })
  return found === undefined
    ? failure(404, 'RecordNotFound', 'The record, or a record before it, cannot be read from the network.')
    : NextResponse.json(found, { headers })
}
