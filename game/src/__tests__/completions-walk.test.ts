import { chain, drop, isEmpty, join, map, reduce, reduced, take, without } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { completions } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { GameState, GameStatusEnum } from '../types'

// Each token that completions() offers must lead to a command that the reducer accepts. This
// plays games with a fixed sequence of numbers, and at each position it follows the offered
// tokens. A partial command with no completion is a dead end: the player was offered a move
// that cannot be finished.

// how many of the offered tokens to follow at each step
const BREADTH = 5
const MAX_TURNS = 1500

type Walk = { state: GameState; seed: number; deadEnds: string[]; stuck: boolean }

// a linear congruential generator, so that a game is the same on each run
const next = (seed: number): number => (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff

// some of the tokens, from a start that changes with the seed
const some = (seed: number, tokens: string[]): string[] =>
  take(BREADTH, [...drop(seed % Math.max(1, tokens.length), tokens), ...tokens])

type Found = { moves: string[][]; deadEnds: string[][] }

const follow =
  (state: GameState, seed: number) =>
  (partial: string[]): Found => {
    const tokens = completions(state, partial)
    if (isEmpty(tokens)) return { moves: [], deadEnds: [partial] }
    return reduce(
      (found: Found, token: string): Found => {
        const below = follow(state, next(seed + token.length))([...partial, token])
        return { moves: [...found.moves, ...below.moves], deadEnds: [...found.deadEnds, ...below.deadEnds] }
      },
      { moves: tokens.includes('') ? [partial] : [], deadEnds: [] },
      some(seed, without([''], tokens))
    )
  }

// prefer a move that does something, so that the game builds and uses many buildings
const pick = (seed: number, moves: string[][]): string[] => {
  const busy = moves.filter(([command]) => command !== 'COMMIT' && command !== 'CONVERT')
  const from = isEmpty(busy) || seed % 7 === 0 ? moves : busy
  return from[seed % from.length]
}

const turn = (walk: Walk, index: number): Walk | ReturnType<typeof reduced<Walk>> => {
  if (walk.state.status === GameStatusEnum.FINISHED) return reduced(walk)
  const { moves, deadEnds } = follow(walk.state, walk.seed)([])
  const found = [...walk.deadEnds, ...map(join(' '), deadEnds)]
  if (isEmpty(moves)) return reduced({ ...walk, deadEnds: found, stuck: true })
  const command = chain((token: string) => token.split(' '), pick(walk.seed, moves))
  return {
    // the timestamp steps the randomizer of the variants that use one
    state: reducer(walk.state, [...command, `#${1800000000 + index * 37}`])!,
    seed: next(walk.seed),
    deadEnds: found,
    stuck: false,
  }
}

const play = (config: string, start: string, seed: number): Walk =>
  reduce(
    turn as (walk: Walk, index: number) => Walk,
    {
      state: reduce((state: GameState, command: string) => reducer(state, command.split(' '))!, initialState, [
        config,
        start,
      ]),
      seed,
      deadEnds: [],
      stuck: false,
    },
    Array.from({ length: MAX_TURNS }, (_, index) => index)
  )

const games: [config: string, start: string][] = [
  ['CONFIG 2 france long', 'START 1 R G'],
  ['CONFIG 2 ireland short', 'START 2 R G'],
  ['CONFIG 3 ireland long', 'START 3 R G B'],
  ['CONFIG 4 france short', 'START 4 R G B W'],
  ['CONFIG 1 france long', 'START 5 R'],
  ['CONFIG 1 ireland long', 'START 6 R'],
  ['CONFIG 1 ireland long robbins', 'START 7 R'],
  ['CONFIG 1 france long robbins!', 'START 8 R'],
]

describe('completions lead to a command that the reducer accepts', () => {
  games.forEach(([config, start], index) => {
    it(`${config}`, () => {
      const walk = play(config, start, 17 + index)
      expect(walk.deadEnds).toStrictEqual([])
      expect(walk.stuck).toBe(false)
    })
  })
})
