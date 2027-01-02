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

// the active player can go to this building, as from a Guesthouse
const canUse = (building: BuildingEnum) =>
  withFrame({ mainActionUsed: true, bonusActions: [], usableBuildings: [building], nextUse: NextUseClergy.Free })

const solo = play(['CONFIG 1 ireland long', 'START 42 R'])

const active = (state: GameState): Tableau => state.players![state.frame!.activePlayerIndex]

describe('Locutory', () => {
  it('lets the Locutory give a build when the prior is not on a building', () => {
    const state = withActive({ penny: 2 })(canUse(BuildingEnum.Locutory)(solo))
    expect(completions(state, ['USE', BuildingEnum.Locutory])).toStrictEqual(['PnPn', ''])
    const used = reducer(state, ['USE', BuildingEnum.Locutory, 'PnPn'])!
    expect(used.frame!.bonusActions.includes(GameCommandEnum.BUILD)).toBe(true)
    expect(active(used).clergy).toStrictEqual(active(state).clergy)
  })
})
