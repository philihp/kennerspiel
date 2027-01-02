import { mergeLeft, modifyPath, reduce } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { completions } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { BuildingEnum, Frame, GameCommandEnum, GameState, NextUseClergy, Tableau } from '../types'

const play = (commands: string[]): GameState =>
  reduce((state, command) => reducer(state, command.split(' '))!, initialState as GameState, commands)

const withFrame = (patch: Partial<Frame>) => (state: GameState) =>
  modifyPath(['frame'], mergeLeft(patch), state) as GameState

const withActive = (patch: Partial<Tableau>) => (state: GameState) =>
  modifyPath(['players', state.frame!.activePlayerIndex], mergeLeft(patch), state) as GameState

const solo = play(['CONFIG 1 ireland long', 'START 42 R'])

const rich = { wood: 9, clay: 9, stone: 9, straw: 9, penny: 9, sheep: 9, grain: 9, peat: 9 }

describe('the end of a solo neutral building phase', () => {
  it('ends the use of the neutral buildings when the player settles', () => {
    // the end of a solo neutral building phase: all buildings are built, the neutral prior can work
    const state = withFrame({
      neutralBuildingPhase: true,
      mainActionUsed: true,
      bonusActions: [GameCommandEnum.SETTLE, GameCommandEnum.COMMIT],
      usableBuildings: [BuildingEnum.Priory],
      nextUse: NextUseClergy.OnlyPrior,
    })(withActive(rich)({ ...solo, buildings: [] }))
    const [settlement] = completions(state, ['SETTLE'])
    const [place] = completions(state, ['SETTLE', settlement])
    const [payment] = completions(state, ['SETTLE', settlement, place])
    const settled = reducer(state, ['SETTLE', settlement, ...place.split(' '), payment])!
    expect(settled.frame).toMatchObject({ neutralBuildingPhase: false, usableBuildings: [] })
    expect(completions(settled, []).includes(GameCommandEnum.USE)).toBe(false)
    expect(completions(settled, []).includes(GameCommandEnum.COMMIT)).toBe(true)
  })
})
