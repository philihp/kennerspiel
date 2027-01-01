import { describe as d, it as test, expect } from '../../testHelpers'
import { control, GameCommandConfigParams, GameState, initialState, reducer } from 'hathora-et-labora-game'
import { nextFrame, pickFrameFlow } from 'hathora-et-labora-game/dist/board/frame.js'
import { GameCommandEnum, GameStatusEnum, OrdinalFrame, SettlementRound } from 'hathora-et-labora-game/dist/types'
import { chain, filter, includes, map, reduce, unfold, values } from 'ramda'
import { isSettlementFrame, SettlementPhase, settlementPhase } from '../settlementPhase'

type Playing = GameState & Required<Pick<GameState, 'config' | 'frame'>>

const start = (config: string, colors: string): Playing =>
  reduce((state: GameState, command: string) => reducer(state, command.split(' ')) as GameState, initialState, [
    `CONFIG ${config}`,
    `START 42 ${colors}`,
  ]) as Playing

const phaseOf = ({ config, frame }: Playing) => settlementPhase(config, frame)

// each frame of a game in which nobody does anything
const frames = (state: Playing): Playing[] =>
  unfold(
    ([current, left]: [Playing, number]): false | [Playing, [Playing, number]] =>
      left > 0 && current.status !== GameStatusEnum.FINISHED && [current, [nextFrame(current) as Playing, left - 1]],
    [state, 200]
  )

const phases = (config: string, colors: string): SettlementPhase[] =>
  chain(
    (state) => {
      const phase = phaseOf(state)
      return phase === undefined ? [] : [phase]
    },
    frames(start(config, colors))
  )

const { A, B, C, D, E } = SettlementRound

d('settlementPhase', () => {
  test('nothing in an action round', () => expect(phaseOf(start('3 france long', 'R G B'))).toBeUndefined())

  test('gives each player of phase A in turn order', () =>
    expect(phases('3 france long', 'R G B').slice(0, 3)).toStrictEqual([
      { round: A, current: 2, upcoming: [0, 1] },
      { round: A, current: 0, upcoming: [1] },
      { round: A, current: 1, upcoming: [] },
    ]))

  test('finds all of the phases for each number of players', () => {
    const rounds = (config: string, colors: string) => map(({ round }) => round, phases(config, colors))
    expect(rounds('4 france long', 'R G B W')).toStrictEqual([
      A,
      A,
      A,
      A,
      B,
      B,
      B,
      B,
      C,
      C,
      C,
      C,
      D,
      D,
      D,
      D,
      E,
      E,
      E,
      E,
    ])
    expect(rounds('3 ireland short', 'R G B')).toStrictEqual([A, A, A, B, B, B, C, C, C, D, D, D, E, E, E])
    expect(rounds('2 france long', 'R G')).toStrictEqual([A, A, B, B, C, C, D, D])
    expect(rounds('1 france long', 'R')).toStrictEqual([A, B, C, D])
    expect(rounds('1 france long robbins', 'R')).toStrictEqual([A, B, C, D])
  })

  test('stays after the player settles, before the commit', () => {
    const state = frames(start('3 france long', 'R G B')).find((s) => phaseOf(s) !== undefined)!
    const settled = { ...state, frame: { ...state.frame, bonusActions: [] } }
    expect(control(settled, []).flow[0].settle).toBe(false)
    expect(phaseOf(settled)).toStrictEqual(phaseOf(state))
  })

  test('ignores SETTLE from the Castle in an action round', () => {
    const state = start('3 france long', 'R G B')
    expect(
      phaseOf({ ...state, frame: { ...state.frame, mainActionUsed: true, bonusActions: [GameCommandEnum.SETTLE] } })
    ).toBeUndefined()
  })

  test('no action frame has the same player and next frame as a settlement frame', () => {
    const configs = [
      ...map((players) => ({ players, length: 'long', country: 'france' }), [1, 2, 3, 4]),
      ...map((players) => ({ players, length: 'short', country: 'france' }), [2, 3, 4]),
      { players: 1, length: 'long', country: 'france', variant: 'robbins' },
      { players: 1, length: 'long', country: 'france', variant: 'robbins!' },
    ] as GameCommandConfigParams[]
    const shared = map((config) => {
      const flow = pickFrameFlow(config)
      const keysOf = (keep: (f: OrdinalFrame) => boolean): string[] =>
        map((f: OrdinalFrame) => `${f.currentPlayerIndex} ${f.next}`, filter(keep, values(flow)))
      const settling = keysOf(isSettlementFrame)
      // the last frame of the game points to itself, and has no main action used
      const acting = keysOf((f) => !isSettlementFrame(f) && flow[f.next] !== f)
      return filter((key) => includes(key, settling), acting)
    }, configs)
    expect(shared).toStrictEqual(map(() => [], configs))
  })
})
