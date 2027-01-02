import { all, isEmpty, map, mergeLeft, modifyPath, reduce } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { completions } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { BuildingEnum, Frame, GameCommandEnum, GameState, Tableau, Tile } from '../types'

const play = (commands: string[]): GameState =>
  reduce((state, command) => reducer(state, command.split(' '))!, initialState as GameState, commands)

const withFrame = (patch: Partial<Frame>) => (state: GameState) =>
  modifyPath(['frame'], mergeLeft(patch), state) as GameState

const withActive = (patch: Partial<Tableau>) => (state: GameState) =>
  modifyPath(['players', state.frame!.activePlayerIndex], mergeLeft(patch), state) as GameState

const mapTiles =
  (change: (tile: Tile) => Tile) =>
  (landscape: Tile[][]): Tile[][] =>
    map((row: Tile[]) => map(change, row), landscape)

const allOccupied = mapTiles(([land]) => (land ? [land, BuildingEnum.Forest] : []))

const opening = play(['CONFIG 3 france long', 'START 42 R G B'])

const active = (state: GameState): Tableau => state.players![state.frame!.activePlayerIndex]

const rich = { wood: 9, clay: 9, stone: 9, straw: 9, penny: 9, sheep: 9, grain: 9, peat: 9 }

describe('BUILD and SETTLE need a space', () => {
  it('offers to BUILD only a building that has a space', () => {
    const state = withActive(rich)(opening)
    const buildings = completions(state, ['BUILD'])
    expect(buildings.includes(BuildingEnum.StoneMerchant)).toBe(true)
    // there is no coast for it
    expect(buildings.includes(BuildingEnum.HarborPromenade)).toBe(false)
    expect(all((building) => !isEmpty(completions(state, ['BUILD', building])), buildings)).toBe(true)
  })

  it('does not offer BUILD when there is no space', () => {
    const state = withActive({ ...rich, landscape: allOccupied(active(opening).landscape) })(opening)
    expect(completions(state, []).includes(GameCommandEnum.BUILD)).toBe(false)
  })

  it('does not offer SETTLE when there is no space', () => {
    const settling = withFrame({ bonusActions: [GameCommandEnum.SETTLE] })(withActive(rich)(opening))
    expect(completions(settling, []).includes(GameCommandEnum.SETTLE)).toBe(true)
    const full = withActive({ landscape: allOccupied(active(opening).landscape) })(settling)
    expect(completions(full, ['SETTLE'])).toStrictEqual([])
    expect(completions(full, []).includes(GameCommandEnum.SETTLE)).toBe(false)
  })
})
