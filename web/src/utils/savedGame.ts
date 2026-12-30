import { GameState, initialState, stripComment, Tableau } from 'hathora-et-labora-game'
import {
  findIndex,
  head,
  isNil,
  join,
  last,
  map,
  pipe,
  pluck,
  reject,
  scan,
  split,
  startsWith,
  take,
  uniq,
} from 'ramda'
import { applyCommand, asPlaying, engineColorToEntrantColor, tokenize } from '@/mcp/engine'
import { Enums } from '@/supabase.types'

// A saved game is a text file with one command on each line. The engine makes the same state from the same commands,
// thus the commands are the entire state of the game: the board, the seed, and the timestamps of the random draws.

export type LoadedGame = { commands: string[]; colors: Enums<'color'>[] }
export type LoadResult = { game: LoadedGame; error?: undefined } | { game?: undefined; error: string }

const EXTENSION = 'txt'

export const saveGame = (commands: string[]): string => `${join('\n', commands)}\n`

export const savedGameName = (instanceId: string, commands: string[]): string =>
  `kennerspiel-${instanceId}-${commands.length}.${EXTENSION}`

// a line that is empty, or that has only a comment, is not a command
const parseLines: (text: string) => string[] = pipe(
  split(/\r?\n/),
  map(pipe(tokenize, join(' '))),
  reject((line: string) => stripComment(line) === '')
)

// the initial state, then the state after each command. After an illegal command, all states are undefined
const statesOf: (commands: string[]) => (GameState | undefined)[] = scan(
  (state: GameState | undefined, command: string) => state && applyCommand(state, split(' ', command)),
  initialState as GameState | undefined
)

const colorsOf = (state?: GameState): Enums<'color'>[] =>
  pipe(
    // a solo game also has a neutral player, who has no seat
    take(state?.config?.players ?? 0),
    map(({ color }: Tableau) => engineColorToEntrantColor(color)),
    reject(isNil)
  )(asPlaying(state)?.players ?? []) as Enums<'color'>[]

export const loadGame = (text: string): LoadResult => {
  const commands = parseLines(text)
  if (!startsWith('CONFIG ', head(commands) ?? '') || !startsWith('START ', commands[1] ?? ''))
    return { error: 'A saved game must begin with a CONFIG command and a START command.' }

  const states = statesOf(commands)
  const illegal = findIndex(isNil, states)
  if (illegal !== -1) return { error: `Command ${illegal} is not legal: ${commands[illegal - 1]}` }

  const state = last(states)
  const colors = uniq(colorsOf(state))
  return colors.length === state?.config?.players
    ? { game: { commands, colors } }
    : { error: 'The START command must have one different color for each player.' }
}
