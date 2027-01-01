import { map, reduce, split } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { builders } from '../builders'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { BuildingEnum, GameState, PlayerColor, Tableau } from '../types'

const play = (commands: string[]): GameState =>
  reduce<string[], GameState>(
    (state, command) => reducer(state, command as Parameters<typeof reducer>[1]) as GameState,
    initialState,
    map(split(' '), commands)
  )

const withPlayer = (index: number, changes: Partial<Tableau>, state: GameState): GameState => ({
  ...state,
  players: state.players!.map((player, i) => (i === index ? { ...player, ...changes } : player)),
})

const NOTHING = { penny: 0, nickel: 0, clay: 0, wood: 0, stone: 0, straw: 0, grain: 0, wine: 0, whiskey: 0 }

const { Red, Green } = PlayerColor

describe('builders', () => {
  const start = play(['CONFIG 3 france long', 'START 42 R G B'])
  const indexOf = (color: PlayerColor) => start.players!.findIndex((player) => player.color === color)
  // nobody has anything
  const poor = reduce((state, index) => withPlayer(index, NOTHING, state), start, [0, 1, 2])
  const give = (color: PlayerColor, goods: Partial<Tableau>, state: GameState = poor) =>
    withPlayer(indexOf(color), goods, state)

  it('has an entry for each unbuilt building', () => {
    expect(Object.keys(builders(start)).sort()).toStrictEqual([...start.buildings!].sort())
  })

  it('gives nobody when nobody has the goods', () => {
    expect(builders(poor)[BuildingEnum.PeatCoalKiln]).toStrictEqual([])
  })

  it('gives each player who has the goods, whoever is to move', () => {
    const state = give(Green, { clay: 1 }, give(Red, { clay: 1 }))
    expect([...builders(state)[BuildingEnum.PeatCoalKiln]!].sort()).toStrictEqual([Green, Red])
    expect(builders(state)[BuildingEnum.Market]).toStrictEqual([])
  })

  it('uses grain as straw', () => {
    expect(builders(give(Red, { clay: 1, grain: 1 }))[BuildingEnum.FuelMerchant]).toStrictEqual([Red])
  })

  it('needs a place on the landscape', () => {
    // the Harbor Promenade goes on a coast, and nobody starts with one
    expect(builders(give(Red, { wood: 1, stone: 1 }))[BuildingEnum.HarborPromenade]).toStrictEqual([])
  })

  it('includes a player who can buy the landscape first', () => {
    const price = start.plotPurchasePrices![0]
    const goods = { wood: 1, stone: 1 }
    expect(builders(give(Red, { ...goods, penny: price }))[BuildingEnum.HarborPromenade]).toStrictEqual([Red])
    expect(builders(give(Red, { ...goods, penny: price - 1 }))[BuildingEnum.HarborPromenade]).toStrictEqual([])
  })

  it('does not spend the same coins on landscape and building', () => {
    const price = start.plotPurchasePrices![0]
    const quarry = { ...poor, buildings: [BuildingEnum.QuarryA] }
    expect(builders(give(Red, { penny: 5 + price - 1 }, quarry))[BuildingEnum.QuarryA]).toStrictEqual([])
    expect(builders(give(Red, { penny: 5 + price }, quarry))[BuildingEnum.QuarryA]).toStrictEqual([Red])
  })

  it('includes a player who can buy a district for space', () => {
    const full = map(
      map(([land, building]) => (land === undefined ? [] : [land, building ?? BuildingEnum.Forest])),
      poor.players![indexOf(Red)].landscape
    ) as Tableau['landscape']
    const price = start.districtPurchasePrices![0]
    expect(builders(give(Red, { clay: 1, landscape: full }))[BuildingEnum.PeatCoalKiln]).toStrictEqual([])
    expect(builders(give(Red, { clay: 1, penny: price, landscape: full }))[BuildingEnum.PeatCoalKiln]).toStrictEqual([
      Red,
    ])
  })

  it('does not include the neutral player', () => {
    const solo = play(['CONFIG 1 france long', 'START 42 R'])
    const rich = withPlayer(1, { clay: 9, wood: 9, stone: 9, straw: 9 }, withPlayer(0, NOTHING, solo))
    expect(builders(rich)[BuildingEnum.PeatCoalKiln]).toStrictEqual([])
  })
})
