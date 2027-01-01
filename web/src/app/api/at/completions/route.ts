import { NextRequest, NextResponse } from 'next/server'
import { all, is } from 'ramda'
import { legalAfter } from '@/atproto/view'
import { failure, headers } from '../network'

// POST /api/at/completions  { "commands": [...], "partial": [...], "rules": "kennerspiel/ora@0.22.0" }
//
// The words that can come next in a command, after the commands of a game. The route replays the commands with
// the game engine. It reads nothing from the network, thus a client can ask for each word while the player
// composes a command. The commands and the rules come from the fields `commands` and `rules` of /api/at/thread.
// With no `rules`, the route uses the rules of a game record that has none (kennerspiel/ora@0.22.0).

const MAX_COMMANDS = 5000
const MAX_WORDS = 40
const MAX_LENGTH = 256

const isWords = (limit: number, value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= limit &&
  all((word: unknown) => is(String, word) && word.length <= MAX_LENGTH, value)

export const POST = async (request: NextRequest) => {
  const { commands, partial = [], rules } = (await request.json().catch(() => ({}))) as Record<string, unknown>
  if (!isWords(MAX_COMMANDS, commands) || !isWords(MAX_WORDS, partial))
    return failure(400, 'InvalidRequest', 'The body must have the lists of text `commands` and `partial`.')
  if (rules !== undefined && (!is(String, rules) || rules.length > MAX_LENGTH))
    return failure(400, 'InvalidRequest', 'The field `rules` must be a text, as the field `rules` of the game.')
  const found = legalAfter(commands, partial, rules as string | undefined)
  return found === undefined
    ? failure(400, 'NotAGame', 'The commands are not a game that started.')
    : NextResponse.json(found, { headers })
}

export const OPTIONS = () =>
  new NextResponse(null, {
    status: 204,
    headers: { ...headers, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' },
  })
