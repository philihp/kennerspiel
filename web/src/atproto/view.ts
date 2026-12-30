import { control, GameState, GameStatusEnum } from 'hathora-et-labora-game'
import { isEmpty, last, map, omit, pluck, take, uniq } from 'ramda'
import { applyCommand, stampCommand, usesTimestamps } from '@/mcp/engine'
import { Node, refOf } from './records'
import { configOf, freeColors, isFull, judge, movers, phaseOf, seatLine, startLine, Thread } from './thread'
import { acceptedReplies, lineTo, movesAfter, threadsOf, tipsAfter, Tree } from './tree'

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

const playOf = (thread: Thread, partial: string[]) => {
  const { state } = thread
  if (!isPlayable(state)) return undefined
  const { completion = [], score } = control(state, partial)
  const playing = state.status === GameStatusEnum.PLAYING
  const completions = playing ? completion : []
  return {
    state: omit(['randGen'], state),
    score,
    partial,
    partial_is_complete_command: playing && !isEmpty(partial) && applyCommand(state, partial) !== undefined,
    completions: take(MAX_COMPLETIONS, completions),
    completions_left_out: Math.max(0, completions.length - MAX_COMPLETIONS),
  }
}

/**
 * The view of the record at `uri`. The result is undefined when the tree does not have the line to that record.
 *
 * To make the next record, a client writes a `com.kennerspiel.ora.move` record with `reply.root` = `root`,
 * `reply.parent` = `tip`, and a command from `lobby` or from `completions`.
 */
export const view = (tree: Tree, uri: string, options: ViewOptions) => {
  const line = lineTo(tree, uri)
  if (line === undefined) return undefined
  const threads = threadsOf(tree)
  const replies = acceptedReplies(tree, threads)
  // the thread of a record that the rules refuse is the thread of the record before it, with the refusal
  const thread = threads[uri] ?? judge(line)
  const [first] = thread.nodes
  const tip = last(thread.nodes)
  if (first === undefined || tip === undefined) return undefined
  const { refused } = thread
  return {
    uri,
    root: refOf(first),
    tip: refOf(tip),
    phase: phaseOf(thread),
    config: configOf(thread),
    seats: thread.seats,
    // the accounts that can make the next move
    movers: movers(thread),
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

export type View = NonNullable<ReturnType<typeof view>>
