import { all, assocPath, isEmpty, map, mergeLeft, modifyPath, reduce } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { completions } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { BuildingEnum, Frame, GameCommandEnum, GameState, NextUseClergy, Tableau, Tile } from '../types'

// Each case here was a token that completions() offered, and that no command could follow.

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
const allOccupied = mapTiles(([land]) => (land ? [land, BuildingEnum.Forest] : []))

const opening = play(['CONFIG 3 france long', 'START 42 R G B'])
const solo = play(['CONFIG 1 ireland long', 'START 42 R'])
const active = (state: GameState): Tableau => state.players![state.frame!.activePlayerIndex]
const rich = { wood: 9, clay: 9, stone: 9, straw: 9, penny: 9, sheep: 9, grain: 9, peat: 9 }

describe('completions without a dead end', () => {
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

  it('does not offer to take goods when the wheel has no token', () => {
    // in a solo game, the wheel removes the tokens
    const state = assocPath(['rondel'], { pointingBefore: 5 }, solo) as GameState
    const commands = completions(state, [])
    expect(commands.includes(GameCommandEnum.USE)).toBe(false)
    expect(commands.includes(GameCommandEnum.FELL_TREES)).toBe(false)
    expect(commands.includes(GameCommandEnum.CUT_PEAT)).toBe(false)
  })

  it('still offers the buildings that have a token on the wheel', () => {
    const state = assocPath(['rondel'], { pointingBefore: 5, coin: 2 }, solo) as GameState
    expect(completions(state, ['USE'])).toStrictEqual([BuildingEnum.CloisterOfficeR])
  })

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

  it('lets the Locutory give a build when the prior is not on a building', () => {
    const state = withActive({ penny: 2 })(canUse(BuildingEnum.Locutory)(solo))
    expect(completions(state, ['USE', BuildingEnum.Locutory])).toStrictEqual(['PnPn', ''])
    const used = reducer(state, ['USE', BuildingEnum.Locutory, 'PnPn'])!
    expect(used.frame!.bonusActions.includes(GameCommandEnum.BUILD)).toBe(true)
    expect(active(used).clergy).toStrictEqual(active(state).clergy)
  })

  it("does not offer a book to the Druid's House from a player who has none", () => {
    const state = withActive({ book: 0 })(canUse(BuildingEnum.DruidsHouse)(solo))
    expect(completions(state, ['USE', BuildingEnum.DruidsHouse])).toStrictEqual([''])
    const withBook = withActive({ book: 2 })(state)
    expect(completions(withBook, ['USE', BuildingEnum.DruidsHouse])).toStrictEqual(['', 'Bo'])
  })

  it('lets a clergyman go to the Estate and give nothing', () => {
    const poor = map(() => 0, rich)
    const state = withActive(poor)(canUse(BuildingEnum.Estate)(opening))
    expect(completions(state, ['USE', BuildingEnum.Estate])).toStrictEqual([''])
  })

  it('pays for a plot with a penny, a wine and a whiskey', () => {
    const state = withActive({ penny: 1, nickel: 0, wine: 1, whiskey: 1 })({ ...opening, plotPurchasePrices: [4] })
    const [y] = completions(state, ['BUY_PLOT'])
    const [side] = completions(state, ['BUY_PLOT', y])
    expect(completions(state, ['BUY_PLOT', y, side])).toStrictEqual([''])
    expect(active(reducer(state, ['BUY_PLOT', y, side])!)).toMatchObject({ penny: 0, wine: 0, whiskey: 0 })
  })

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
