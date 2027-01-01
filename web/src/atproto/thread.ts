import { GameState, GameStatusEnum, PlayerColor, splitTimestamp, stripComment } from '@kennerspiel/ora'
import {
  any,
  equals,
  filter,
  head,
  includes,
  isEmpty,
  join,
  last,
  map,
  pluck,
  propEq,
  reduce,
  reject,
  values,
} from 'ramda'
import { match, P } from 'ts-pattern'
import { activePlayerColor, asPlaying, tokenize, usesTimestamps } from '@/mcp/engine'
import { applyWith, Engine, engineFor, replayWith } from './engines'
import { LobbyConfig, parseConfig } from '@/mcp/lobby'
import { Node, refOf } from './records'

// One line of a game tree, from the first record to a reply, and what the rules make of it.
//
// A PDS stores what its account writes. It does not know the rules of the game, thus each reader is the judge:
// the reader replays the line, and stops at the first record that breaks a rule.

export type Seat = { color: PlayerColor; did: string }

export type Refusal = { node: Node; reason: string }

export type Thread = {
  // the records that the rules accept, the first record first
  nodes: Node[]
  // the players, in the sequence that they took their seats
  seats: Seat[]
  // the commands that the engine replays: CONFIG, START, then the moves
  commands: string[]
  state?: GameState
  // the engine of the rules that the game record names. The whole line is replayed with it.
  engine?: Engine
  // the first record that broke a rule. Records after it are not read.
  refused?: Refusal
}

export type Phase = 'empty' | 'lobby' | 'playing' | 'finished'

export const SEAT = 'SEAT'
export const START = 'START'
const CONFIG = 'CONFIG'

export const COLORS: PlayerColor[] = values(PlayerColor)

export const EMPTY: Thread = { nodes: [], seats: [], commands: [] }

export const phaseOf = (thread: Thread): Phase =>
  match<GameStatusEnum | undefined, Phase>(thread.state?.status)
    .with(undefined, () => 'empty')
    .with(GameStatusEnum.SETUP, () => 'lobby')
    .with(GameStatusEnum.PLAYING, () => 'playing')
    .with(GameStatusEnum.FINISHED, () => 'finished')
    .exhaustive()

export const configOf = (thread: Thread): LobbyConfig | undefined => parseConfig(head(thread.commands))

export const seatCount = (thread: Thread): number => configOf(thread)?.players ?? 0

export const freeColors = (thread: Thread): PlayerColor[] =>
  thread.seats.length >= seatCount(thread)
    ? []
    : reject((color: PlayerColor) => any(propEq(color, 'color'), thread.seats), COLORS)

const hasSeat = (thread: Thread, did: string): boolean => any(propEq(did, 'did'), thread.seats)

export const isFull = (thread: Thread): boolean =>
  phaseOf(thread) === 'lobby' && thread.seats.length === seatCount(thread)

export const canStart = (thread: Thread, did: string): boolean => isFull(thread) && hasSeat(thread, did)

// the accounts that can make the next move. In the solo game the player also moves for the neutral player.
export const movers = (thread: Thread): string[] => {
  const playing = asPlaying(thread.state)
  if (playing === undefined || playing.status !== GameStatusEnum.PLAYING) return []
  const active = activePlayerColor(playing)
  return pluck('did', thread.seats.length === 1 ? thread.seats : filter(propEq(active, 'color'), thread.seats))
}

export const canMove = (thread: Thread, did: string): boolean => includes(did, movers(thread))

// the command of a record, as the engine stores it: one space between the words
const line = (node: Node): string => join(' ', tokenize(node.command))

// the words of the command, without its comment
const words = (node: Node): string[] => tokenize(stripComment(node.command))

const hasTimestamp = (node: Node): boolean => splitTimestamp(tokenize(node.command))[1] !== undefined

// in a variant with random draws, the timestamp of a command is the source of the draw
const lacksTimestamp = (thread: Thread, node: Node): boolean => usesTimestamps(thread.commands) && !hasTimestamp(node)

export const seatLine = (color: PlayerColor): string => `${SEAT} ${color}`

export const startLine = (thread: Thread, seed: number): string =>
  join(' ', [START, String(seed), ...pluck('color', thread.seats)])

// A rule gives the changes to the thread, or the reason why it refuses the record
type Rule = (thread: Thread, node: Node) => Partial<Thread> | string

const NO_TIMESTAMP = 'In this variant, a command must have a timestamp.'

const open: Rule = (_thread, node) => {
  if (node.reply !== undefined) return 'The first record of a game cannot be a reply.'
  const engine = engineFor(node.rules)
  if (engine === undefined) return `This website cannot replay the rules ${node.rules}.`
  const command = line(node)
  const state = parseConfig(command) === undefined ? undefined : replayWith(engine)([command])
  return state === undefined
    ? 'The first record must have a legal CONFIG command.'
    : { commands: [command], state, engine }
}

// the engine of the game. A rule after `open` runs only when `open` accepted the first record.
const engineOf = (thread: Thread): Engine => thread.engine as Engine

const sit: Rule = (thread, node) => {
  const [, color, ...rest] = words(node)
  if (!includes(color, COLORS) || !isEmpty(rest)) return `A seat is one of: ${join(', ', map(seatLine, COLORS))}.`
  if (thread.seats.length >= seatCount(thread)) return 'All the seats are taken.'
  if (!includes(color, freeColors(thread))) return 'This color is taken.'
  return { seats: [...thread.seats, { color: color as PlayerColor, did: node.did }] }
}

const begin: Rule = (thread, node) => {
  const [, seed, ...colors] = words(node)
  if (!isFull(thread)) return 'The game can start when all the seats are taken.'
  if (!hasSeat(thread, node.did)) return 'Only a player with a seat can start the game.'
  if (!/^\d+$/.test(seed ?? '')) return 'START must have a seed.'
  if (!equals(colors, pluck('color', thread.seats) as string[]))
    return 'START must name the colors of the seats, in the sequence that they were taken.'
  if (lacksTimestamp(thread, node)) return NO_TIMESTAMP
  const state = applyWith(engineOf(thread))(thread.state as GameState, tokenize(node.command))
  return state === undefined
    ? 'The game engine refused the start.'
    : { commands: [...thread.commands, line(node)], state }
}

const play: Rule = (thread, node) => {
  const tokens = words(node)
  if (isEmpty(tokens)) return 'The record has no command.'
  if (includes(head(tokens), [CONFIG, START, SEAT])) return 'The game has started.'
  if (!canMove(thread, node.did)) return 'It is not the turn of this player.'
  if (lacksTimestamp(thread, node)) return NO_TIMESTAMP
  const engine = engineOf(thread)
  const state = applyWith(engine)(thread.state as GameState, tokenize(node.command))
  if (state === undefined) return 'The game engine refused this command.'
  // the engine accepts the first words of a longer command, and then waits for the remaining words
  if (!includes('', engine.completions(thread.state as GameState, tokens))) return 'This command is not complete.'
  return { commands: [...thread.commands, line(node)], state }
}

const refuse =
  (reason: string): Rule =>
  () =>
    reason

const ruleFor = (thread: Thread, node: Node): Rule =>
  match<[Phase, string | undefined], Rule>([phaseOf(thread), head(words(node))])
    .with(['empty', P._], () => open)
    .with(['lobby', SEAT], () => sit)
    .with(['lobby', START], () => begin)
    .with(['lobby', P._], () => refuse('Before the start, a reply must take a seat or start the game.'))
    .with(['playing', P._], () => play)
    .with(['finished', P._], () => refuse('The game is finished.'))
    .exhaustive()

// a reply must point to the first record of the line, and to the record before it. The CID is the hash of a
// record, thus a parent that changed after the reply does not match.
const isLinked = (thread: Thread, node: Node): boolean =>
  isEmpty(thread.nodes) ||
  equals(node.reply, { root: refOf(head(thread.nodes) as Node), parent: refOf(last(thread.nodes) as Node) })

/** Adds one record to the end of a line. */
export const step = (thread: Thread, node: Node): Thread => {
  if (thread.refused !== undefined) return thread
  const outcome = isLinked(thread, node)
    ? ruleFor(thread, node)(thread, node)
    : 'The reply does not point to this line of the game.'
  return typeof outcome === 'string'
    ? { ...thread, refused: { node, reason: outcome } }
    : { ...thread, ...outcome, nodes: [...thread.nodes, node] }
}

/** Reads a line of the tree. The first record is the first node. */
export const judge: (nodes: Node[]) => Thread = reduce(step, EMPTY)
