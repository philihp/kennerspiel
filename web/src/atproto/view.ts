import { GameState, GameStatusEnum } from '@kennerspiel/ora'
import { filter, isEmpty, last, map, omit, pluck, take, uniq } from 'ramda'
import { activePlayerColor, asPlaying, engineColorToEntrantColor, stampCommand, usesTimestamps } from '@/mcp/engine'
import { applyWith, Engine, engineFor, replayWith } from './engines'
import { Node, refOf } from './records'
import { rulesOf } from './rules'
import { configOf, freeColors, isFull, judge, movers, phaseOf, seatLine, startLine, Seat, Thread } from './thread'
import { acceptedReplies, lineTo, mainTip, movesAfter, Replies, Threads, threadsOf, tipsAfter, Tree } from './tree'

// What a client with no copy of the game engine must know to show one record of a game, and to make the
// next record. The iOS app reads this from the server, and writes its records directly to the PDS of the player.

const MAX_COMPLETIONS = 200

export type ViewOptions = {
  /** The first words of a command, to get the words that can come next. */
  partial?: string[]
  /** The seed of the START command that the view offers. */
  seed: number
  /** The time of the view, in seconds. Variants with random draws put it on the START command. */
  seconds: number
  /**
   * Go to the end of a line. `replies`: the longest line that goes through the record.
   * `game`: the main line of the game from its first record, which is the same for all the players.
   */
  follow?: 'replies' | 'game'
}

const brief = ({ uri, cid, did, command, createdAt }: Node) => ({ uri, cid, did, command, created_at: createdAt })

const isPlayable = (state?: GameState): state is GameState =>
  state?.status === GameStatusEnum.PLAYING || state?.status === GameStatusEnum.FINISHED

// the START command that a player with a seat can send when all the seats are taken
const startCommand = (thread: Thread, { seed, seconds }: ViewOptions): string | undefined => {
  if (phaseOf(thread) !== 'lobby' || !isFull(thread)) return undefined
  const command = startLine(thread, seed)
  return usesTimestamps(thread.commands) ? stampCommand(command, seconds) : command
}

const lobbyOf = (thread: Thread, options: ViewOptions) =>
  phaseOf(thread) !== 'lobby'
    ? undefined
    : {
        free_colors: isFull(thread) ? [] : freeColors(thread),
        seat_commands: isFull(thread) ? [] : map(seatLine, freeColors(thread)),
        // the accounts that can send the start command
        can_start: isFull(thread) ? uniq(pluck('did', thread.seats)) : [],
        start_command: startCommand(thread, options),
      }

/** The words that can come next in a command, for a state of the game. */
export const legal = (engine: Engine, state: GameState, partial: string[]) => {
  const playing = state.status === GameStatusEnum.PLAYING
  const completions = playing ? (engine.control(state, partial).completion ?? []) : []
  return {
    partial,
    partial_is_complete_command: playing && !isEmpty(partial) && applyWith(engine)(state, partial) !== undefined,
    completions: take(MAX_COMPLETIONS, completions),
    completions_left_out: Math.max(0, completions.length - MAX_COMPLETIONS),
  }
}

/**
 * The same as `legal`, for a list of commands and the rules of the game (the field `rules` of the view).
 * This needs no read from the network, thus a client can ask for each word of a command while the player composes
 * it. The result is undefined when the commands are not a game, or when this website does not have the rules.
 */
export const legalAfter = (commands: string[], partial: string[], rules?: string) => {
  const engine = engineFor(rules)
  const state = engine && replayWith(engine)(commands)
  return engine && isPlayable(state) ? legal(engine, state, partial) : undefined
}

const playOf = (thread: Thread, partial: string[]) => {
  const { state, engine } = thread
  return engine && isPlayable(state)
    ? { state: omit(['randGen'], state), score: engine.control(state, partial).score, ...legal(engine, state, partial) }
    : undefined
}

const viewAt = (tree: Tree, threads: Threads, replies: Replies, uri: string, options: ViewOptions) => {
  const line = lineTo(tree, uri)
  if (line === undefined) return undefined
  // the thread of a record that the rules refuse is the thread of the record before it, with the refusal
  const thread = threads[uri] ?? judge(line)
  const [first] = thread.nodes
  const tip = last(thread.nodes)
  if (first === undefined || tip === undefined) return undefined
  const playing = asPlaying(thread.state)
  const { refused } = thread
  const before = thread.nodes[thread.nodes.length - 2]
  return {
    uri,
    root: refOf(first),
    tip: refOf(tip),
    // the record before `tip`. A reply to it starts a different line of the game.
    parent: before && refOf(before),
    updated_at: tip.createdAt,
    phase: phaseOf(thread),
    config: configOf(thread),
    // the rules that the game record names. The server replays the game with the engine of these rules.
    // Send them with the commands to /api/at/completions.
    rules: rulesOf(first.rules),
    seats: thread.seats,
    // the accounts that can make the next move
    movers: movers(thread),
    // the color of the player whose turn it is
    active_color: playing?.status === GameStatusEnum.PLAYING ? activePlayerColor(playing) : undefined,
    commands: thread.commands,
    // in such a variant, each command after CONFIG and SEAT must end with ` #<ISO 8601 time, to the second>`
    uses_timestamps: usesTimestamps(thread.commands),
    lobby: lobbyOf(thread, options),
    ...playOf(thread, options.partial ?? []),
    refused: refused && { ...brief(refused.node), reason: refused.reason },
    // the replies to `tip` that the rules accept, and the ends of the lines that go through it
    replies: map(brief, movesAfter(replies, tip.uri)),
    tips: map(
      (node: Node) => ({ ...brief(node), records_later: (threads[node.uri]?.nodes.length ?? 0) - thread.nodes.length }),
      tipsAfter(replies, threads, tip.uri)
    ),
  }
}

export type View = NonNullable<ReturnType<typeof viewAt>>

/**
 * The view of the record at `uri`. The result is undefined when the tree does not have the line to that record.
 *
 * To make the next record, a client writes a `com.kennerspiel.move` record with `reply.root` = `root`,
 * `reply.parent` = `tip`, and a command from `lobby` or from `completions`.
 */
export const view = (tree: Tree, uri: string, options: ViewOptions): View | undefined => {
  const threads = threadsOf(tree)
  const replies = acceptedReplies(tree, threads)
  const at = (address: string) => viewAt(tree, threads, replies, address, options)
  const here = at(uri)
  if (here === undefined || options.follow === undefined) return here
  const end = options.follow === 'game' ? (mainTip(replies, here.root.uri)?.uri ?? here.root.uri) : here.tips[0]?.uri
  return end === undefined || end === here.uri ? here : at(end)
}

const STATUS = { empty: 'SETUP', lobby: 'SETUP', playing: 'PLAYING', finished: 'FINISHED' } as const

/**
 * One line of the list of games of an account: the game at the end of its main line.
 * The colors are the names that the website uses for a seat (red, green, blue, white).
 */
export const listing = (tree: Tree, uri: string, did: string, options: ViewOptions) => {
  const found = view(tree, uri, { ...options, follow: 'game' })
  return (
    found && {
      instance_id: found.root.uri,
      tip: found.tip.uri,
      my_colors: map(
        (seat: Seat) => engineColorToEntrantColor(seat.color),
        filter((seat: Seat) => seat.did === did, found.seats)
      ),
      status: STATUS[found.phase],
      active_color: engineColorToEntrantColor(found.active_color),
      my_turn: found.movers.includes(did),
      move_count: found.commands.length,
      updated_at: found.updated_at,
    }
  )
}

export type Listing = NonNullable<ReturnType<typeof listing>>
