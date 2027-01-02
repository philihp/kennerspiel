import { map, mergeLeft, modifyPath, reduce } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { completions } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { BuildingEnum, Frame, GameState, NextUseClergy, Tableau, Tile } from '../types'

const play = (commands: string[]): GameState =>
  reduce((state, command) => reducer(state, command.split(' '))!, initialState as GameState, commands)

const withFrame = (patch: Partial<Frame>) => (state: GameState) =>
  modifyPath(['frame'], mergeLeft(patch), state) as GameState

const withActive = (patch: Partial<Tableau>) => (state: GameState) =>
  modifyPath(['players', state.frame!.activePlayerIndex], mergeLeft(patch), state) as GameState

// the active player can go to this building, as from a Guesthouse
const canUse = (building: BuildingEnum) =>
  withFrame({ mainActionUsed: true, bonusActions: [], usableBuildings: [building], nextUse: NextUseClergy.Free })

const mapTiles =
  (change: (tile: Tile) => Tile) =>
  (landscape: Tile[][]): Tile[][] =>
    map((row: Tile[]) => map(change, row), landscape)

const withoutErections = mapTiles(([land]) => (land ? [land] : []))

const opening = play(['CONFIG 3 france long', 'START 42 R G B'])

const solo = play(['CONFIG 1 ireland long', 'START 42 R'])

const active = (state: GameState): Tableau => state.players![state.frame!.activePlayerIndex]

const rich = { wood: 9, clay: 9, stone: 9, straw: 9, penny: 9, sheep: 9, grain: 9, peat: 9 }

describe('a use without effect', () => {
  it('lets a clergyman go to the Chamber of Wonders and not use it', () => {
    const state = canUse(BuildingEnum.ChamberOfWonders)(opening)
    expect(completions(state, ['USE', BuildingEnum.ChamberOfWonders])).toStrictEqual([''])
    expect(reducer(state, ['USE', BuildingEnum.ChamberOfWonders])).toBeDefined()
  })

  it('lets a clergyman go to the Forest Hut when there is no forest', () => {
    const state = withActive({ landscape: withoutErections(active(solo).landscape) })(
      canUse(BuildingEnum.ForestHut)(solo)
    )
    expect(completions(state, ['USE', BuildingEnum.ForestHut])).toStrictEqual([''])
    expect(reducer(state, ['USE', BuildingEnum.ForestHut])).toBeDefined()
  })

  it('lets a clergyman go to the Estate and give nothing', () => {
    const poor = map(() => 0, rich)
    const state = withActive(poor)(canUse(BuildingEnum.Estate)(opening))
    expect(completions(state, ['USE', BuildingEnum.Estate])).toStrictEqual([''])
  })
})
