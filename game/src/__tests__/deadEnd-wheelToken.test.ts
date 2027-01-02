import { assocPath, map, reduce } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { completions } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { BuildingEnum, GameState, Tableau } from '../types'

const play = (commands: string[]): GameState =>
  reduce((state, command) => reducer(state, command.split(' '))!, initialState as GameState, commands)

const solo = play(['CONFIG 1 ireland long', 'START 42 R'])
const active = (state: GameState): Tableau => state.players![state.frame!.activePlayerIndex]

// in a solo game, the wheel removes the tokens
const noTokens = assocPath(['rondel'], { pointingBefore: 5 }, solo) as GameState

// the first command that the completions lead to
const firstCommand = (state: GameState, partial: string[]): string[] => {
  const [token] = completions(state, partial)
  return token === '' ? partial : firstCommand(state, [...partial, ...token.split(' ')])
}

describe('a wheel with no token', () => {
  it('still offers each gathering action', () => {
    expect(completions(noTokens, ['USE'])).toStrictEqual([
      BuildingEnum.ClayMoundR,
      BuildingEnum.FarmYardR,
      BuildingEnum.CloisterOfficeR,
    ])
    expect(completions(noTokens, ['USE', BuildingEnum.ClayMoundR])).toStrictEqual([''])
    expect(completions(noTokens, ['USE', BuildingEnum.CloisterOfficeR])).toStrictEqual([''])
    expect(completions(noTokens, ['USE', BuildingEnum.FarmYardR])).toStrictEqual(['Sh', 'Gn'])
  })

  it('gives no goods', () => {
    const goods = ({ clay, penny, sheep, grain, wood, peat }: Tableau) => ({ clay, penny, sheep, grain, wood, peat })
    const before = goods(active(noTokens))
    map(
      (partial: string[]) => {
        const used = reducer(noTokens, firstCommand(noTokens, partial))!
        expect(goods(used.players![noTokens.frame!.activePlayerIndex])).toStrictEqual(before)
      },
      [
        ['USE', BuildingEnum.ClayMoundR],
        ['USE', BuildingEnum.CloisterOfficeR],
        ['USE', BuildingEnum.FarmYardR],
        ['FELL_TREES'],
        ['CUT_PEAT'],
      ]
    )
  })

  it('still takes the forest or the moor away', () => {
    const erections = (state: GameState): number =>
      active(state)
        .landscape.flat()
        .filter(([, erection]) => erection !== undefined).length
    expect(erections(reducer(noTokens, firstCommand(noTokens, ['FELL_TREES']))!)).toBe(erections(noTokens) - 1)
    expect(erections(reducer(noTokens, firstCommand(noTokens, ['CUT_PEAT']))!)).toBe(erections(noTokens) - 1)
  })
})
