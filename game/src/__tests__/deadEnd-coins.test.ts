import { mergeLeft, modifyPath, reduce } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { completions } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { GameState, Tableau } from '../types'

const play = (commands: string[]): GameState =>
  reduce((state, command) => reducer(state, command.split(' '))!, initialState as GameState, commands)

const withActive = (patch: Partial<Tableau>) => (state: GameState) =>
  modifyPath(['players', state.frame!.activePlayerIndex], mergeLeft(patch), state) as GameState

const opening = play(['CONFIG 3 france long', 'START 42 R G B'])

const active = (state: GameState): Tableau => state.players![state.frame!.activePlayerIndex]

describe('coins from whiskey and wine', () => {
  it('pays for a plot with a penny, a wine and a whiskey', () => {
    const state = withActive({ penny: 1, nickel: 0, wine: 1, whiskey: 1 })({ ...opening, plotPurchasePrices: [4] })
    const [y] = completions(state, ['BUY_PLOT'])
    const [side] = completions(state, ['BUY_PLOT', y])
    expect(completions(state, ['BUY_PLOT', y, side])).toStrictEqual([''])
    expect(active(reducer(state, ['BUY_PLOT', y, side])!)).toMatchObject({ penny: 0, wine: 0, whiskey: 0 })
  })
})
