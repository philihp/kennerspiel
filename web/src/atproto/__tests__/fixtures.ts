import { completions, GameState } from 'hathora-et-labora-game'
import { includes, isEmpty, last, reduce, scan } from 'ramda'
import { applyCommand, replay } from '@/mcp/engine'
import { GAME, MOVE, Node, refOf } from '../records'
import { canMove, movers, seatLine, startLine, Thread, judge } from '../thread'

export const ALICE = 'did:plc:alice'
export const BOB = 'did:plc:bob'
export const CAROL = 'did:plc:carol'

const cid = (uri: string): string => `cid-of-${uri}`

export const gameNode = (did: string, rkey: string, command: string): Node => {
  const uri = `at://${did}/${GAME}/${rkey}`
  return { uri, cid: cid(uri), did, command, createdAt: `2026-12-30T00:00:00.${rkey}Z` }
}

// a reply by an account to the end of a line
export const reply = (line: Node[], did: string, rkey: string, command: string): Node => {
  const uri = `at://${did}/${MOVE}/${rkey}`
  return {
    uri,
    cid: cid(uri),
    did,
    command,
    createdAt: `2026-12-30T00:00:01.${rkey}Z`,
    reply: { root: refOf(line[0]), parent: refOf(last(line) as Node) },
  }
}

export const extend = (line: Node[], did: string, rkey: string, command: string): Node[] => [
  ...line,
  reply(line, did, rkey, command),
]

// the first complete command that the engine offers, as a depth-first search of the completions
const firstMove = (state: GameState, partial: string[] = []): string[] | undefined => {
  const options = completions(state, partial)
  if (!isEmpty(partial) && includes('', options)) return partial
  return reduce<string, string[] | undefined>(
    (found, option) => found ?? (option === '' ? undefined : firstMove(state, [...partial, ...option.split(' ')])),
    undefined,
    options
  )
}

const ACTIONS = ['USE', 'BUILD', 'CUT_PEAT', 'FELL_TREES']

const firstAction = (state: GameState): string[] | undefined =>
  reduce<string, string[] | undefined>(
    (found, verb) => found ?? (includes(verb, completions(state, [])) ? firstMove(state, [verb]) : undefined),
    undefined,
    ACTIONS
  )

// a legal move. At the start of a turn, the first action that the engine offers. After the action, the end of the turn.
export const someMove = (state: GameState, startOfTurn = true): string =>
  (
    (startOfTurn ? firstAction(state) : undefined) ??
    (includes('COMMIT', completions(state, [])) ? ['COMMIT'] : firstMove(state)) ??
    []
  ).join(' ')

const endsTurn = (node: Node): boolean => /^(COMMIT|START)\b/.test(node.command)

// a lobby of two players, with both seats taken: alice is red, bob is blue
export const lobby = (): Node[] => {
  const root = gameNode(ALICE, '000', 'CONFIG 2 france long')
  const one = extend([root], ALICE, '001', seatLine('R' as never))
  return extend(one, BOB, '002', seatLine('B' as never))
}

export const started = (): Node[] => {
  const line = lobby()
  return extend(line, ALICE, '003', startLine(judge(line), 42))
}

// adds moves to a line. Each move is made by the account whose turn it is.
export const playOn = (line: Node[], moves: number, prefix = 'm'): Node[] =>
  last(
    scan(
      (acc: Node[], n: number) => {
        const thread: Thread = judge(acc)
        return extend(
          acc,
          movers(thread)[0],
          `${prefix}${String(n).padStart(3, '0')}`,
          someMove(thread.state as GameState, endsTurn(last(acc) as Node))
        )
      },
      line,
      Array.from({ length: moves }, (_, n) => n)
    )
  ) as Node[]

export { applyCommand, canMove, replay }
