import { NextRequest, NextResponse } from 'next/server'
import { all, is } from 'ramda'
import { legalAfter } from '@/atproto/view'
import { failure, headers } from '../network'

// POST /api/at/completions  { "commands": [...], "partial": [...] }
//
// The words that can come next in a command, after the commands of a game. The route replays the commands with
// the game engine. It reads nothing from the network, thus a client can ask for each word while the player
// composes a command. The commands come from the field `commands` of /api/at/thread.

const MAX_COMMANDS = 5000
const MAX_WORDS = 40
const MAX_LENGTH = 256

const isWords = (limit: number, value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= limit &&
  all((word: unknown) => is(String, word) && word.length <= MAX_LENGTH, value)

export const POST = async (request: NextRequest) => {
  const { commands, partial = [] } = (await request.json().catch(() => ({}))) as Record<string, unknown>
  if (!isWords(MAX_COMMANDS, commands) || !isWords(MAX_WORDS, partial))
    return failure(400, 'InvalidRequest', 'The body must have the lists of text `commands` and `partial`.')
  const found = legalAfter(commands, partial)
  return found === undefined
    ? failure(400, 'NotAGame', 'The commands are not a game that started.')
    : NextResponse.json(found, { headers })
}

export const OPTIONS = () =>
  new NextResponse(null, {
    status: 204,
    headers: { ...headers, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' },
  })
