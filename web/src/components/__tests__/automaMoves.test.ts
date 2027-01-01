import { describe as d, it as test, expect } from '../../testHelpers'
import { flatten, repeat } from 'ramda'
import { automaMoves } from '../automaMoves'
import { gameStates } from '../moveColors'

const robbins = (moves: string[]) =>
  automaMoves(gameStates(['CONFIG 1 france long robbins', 'START 4095 W #2026-11-14T11:55:34Z', ...moves]))

// the start of the game in issue 2139
const opening = [
  'USE LW3 #2026-11-14T12:01:22Z',
  'COMMIT #2026-11-14T12:01:31Z',
  'CUT_PEAT 0 0 #2026-11-14T12:02:53Z',
  'COMMIT #2026-11-14T12:03:06Z',
  'FELL_TREES 2 0 #2026-11-14T12:15:51Z',
  'COMMIT #2026-11-14T12:16:02Z',
  'CUT_PEAT 0 1 Jo #2026-11-14T12:17:16Z',
  'COMMIT #2026-11-14T12:21:49Z',
]

d('automaMoves', () => {
  test('gives no moves before the game starts', () => expect(robbins([])).toStrictEqual([]))

  test('gives one list for each move, and the moves of the player are not in it', () => {
    const moves = robbins(opening)
    expect(moves).toHaveLength(opening.length)
    expect([0, 1, 2, 4, 5, 6].map((i) => moves[i].length)).toStrictEqual([0, 0, 0, 0, 0, 0])
  })

  test('shows the first build when the beam moves past B, in round 3', () => {
    const moves = robbins(opening)
    const isBuild = (move: string) => move.startsWith('BUILD')
    expect(moves[3].filter(isBuild)).toStrictEqual([])
    expect(moves[7].filter(isBuild)).toHaveLength(1)
    expect(/^BUILD [FG]\d\d 1 0$/.test(moves[7].find(isBuild) ?? '')).toBe(true)
  })

  test('shows the token which goes back to 0, at most one for each round', () => {
    const resets = robbins(repeat('COMMIT', 20)).map((moves) => moves.filter((move) => move.startsWith('RESET')))
    expect(flatten(resets).length > 0).toBe(true)
    expect(resets.every((moves) => moves.length <= 1)).toBe(true)
  })

  test('gives no moves for a solo game without the variant', () =>
    expect(
      flatten(automaMoves(gameStates(['CONFIG 1 france long', 'START 69979 W', ...repeat('COMMIT', 20)])))
    ).toStrictEqual([]))
})
