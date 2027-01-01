import { describe, it, expect } from '../testHelpers'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { control } from '../control'
import { forestLocations, erectableLocations } from '../board/landscape'
import { landscapeScope, playersForScope } from '../board/landscapeScope'
import { BuildingEnum, GameState, LandscapeScope } from '../types'
import { map, reduce, split, take, without } from 'ramda'

// Game c857db26-281a-47bf-81df-256a309d533e: one person plays all four colors.
// Seats in the engine: 0 White, 1 Blue, 2 Green, 3 Red.
const moves: string[] = [
  'CONFIG 4 france long',
  'START 43206 R G B W',
  'CONVERT Gn',
  'BUILD G06 3 0',
  'USE G06 PtWo',
  'BUY_DISTRICT 2 PLAINS',
  'COMMIT',
  'BUILD G12 3 0',
  'USE G12 ShGnPnPt',
  'COMMIT',
  'FELL_TREES 2 0',
  'COMMIT',
  'BUILD G01 3 1',
  'USE G01',
  'USE G12 ShGnPnPt',
  'COMMIT',
  'BUILD F09 3 1',
  'COMMIT',
  'USE LB3',
  'BUY_PLOT 0 MOUNTAIN',
  'COMMIT',
  'BUILD G02 3 1',
  'USE G02 PtGnSh Pn',
  'BUY_DISTRICT 2 PLAINS',
  'COMMIT',
  'BUILD F08 3 0',
  'COMMIT',
  'USE F09',
  'USE LW2 Gn',
  'COMMIT',
  'USE LB1',
  'COMMIT',
  'FELL_TREES 1 0',
  'COMMIT',
  'FELL_TREES 2 0 Jo',
  'COMMIT',
  'CUT_PEAT 0 0',
  'COMMIT',
  'BUILD G07 3 1',
  'USE G07',
  'COMMIT',
  'USE LG1',
  'COMMIT',
  'USE LR2 Sh',
  'COMMIT',
  'USE LW1',
  'COMMIT',
  'BUILD G13 5 1',
  'COMMIT',
  'BUILD F04 4 2',
  'COMMIT',
  'USE LR3',
  'COMMIT',
  'FELL_TREES 2 0',
  'COMMIT',
  'USE LB3 Jo',
  'BUY_DISTRICT 2 HILLS',
  'COMMIT',
  'USE LG2 Gn',
  'COMMIT',
  'WORK_CONTRACT G13 Pn',
  'USE G13 PnPn',
  'COMMIT',
  'BUILD F10 0 0',
  'USE F10 1 0',
  'CONVERT Gn',
  'BUILD F03 1 2',
  'COMMIT',
  'USE LB3',
  'COMMIT',
  'USE F04 GnGnGnGn',
  'COMMIT',
  'USE G01',
  'USE F10',
  'COMMIT',
  'USE F09',
  'USE G06 PtPtPt',
  'BUY_DISTRICT 3 HILLS',
  'COMMIT',
  'USE LB2 Sh',
  'COMMIT',
  'SETTLE SG3 3 2 FlFlFlFlPnPnPn',
  'COMMIT',
  'SETTLE SR1 2 0 ShWo',
  'COMMIT',
  'CONVERT Ni',
  'BUY_PLOT 1 COAST',
  'SETTLE SW3 2 2 ShGnGnGpGpPn',
  'COMMIT',
  'SETTLE SB3 5 0 ShShShPn',
  'COMMIT',
  'USE LG1',
  'COMMIT',
  'CUT_PEAT 0 0',
  'COMMIT',
  'FELL_TREES 1 1',
  'COMMIT',
  'WITH_PRIOR',
  'USE G13 PnPn',
  'COMMIT',
  'BUILD F05 2 2',
  'USE F05',
  'COMMIT',
  'USE F08 ClPtShWo',
  'BUY_PLOT -1 COAST',
  'COMMIT',
  'BUILD G18 4 2',
  'COMMIT',
  'BUILD F17 4 2',
  'USE F17 PnBo',
  'COMMIT',
  'BUILD G16 3 0',
  'USE G16',
  'COMMIT',
  'BUILD F11 -1 0',
  'USE F11',
  'COMMIT',
  'USE LW2 JoSh',
  'COMMIT',
  'FELL_TREES 2 0',
  'COMMIT',
  'USE LG1',
  'COMMIT',
  'WORK_CONTRACT G07 Pn',
  'USE G07 PtPtPtPt',
  'COMMIT',
  'CUT_PEAT 0 1',
  'COMMIT',
  'SETTLE SB5 3 2 MtWo',
  'COMMIT',
  'SETTLE SG5 2 0 ShGnPnPnWo',
  'COMMIT',
  'SETTLE SR2 0 0 BrCo',
  'COMMIT',
  'SETTLE SW4 -1 1 ShShShShPtPt',
  'COMMIT',
  'USE LB3',
  'COMMIT',
  'BUILD F21 1 0',
  'COMMIT',
  'USE LR2 Gn',
  'COMMIT',
  'USE F09',
  'USE LW2 Sh',
  'COMMIT',
  'BUILD G19 2 0',
  'BUY_PLOT 2 MOUNTAIN',
  'COMMIT',
  'USE G02 PtClWo Pn',
  'BUY_DISTRICT -1 HILLS',
  'COMMIT',
  'USE F08 GnPnSwWo',
  'BUY_DISTRICT -1 PLAINS',
  'COMMIT',
  'FELL_TREES 0 2',
  'COMMIT',
  'BUILD F14 5 3',
  'USE F14',
  'COMMIT',
  'CUT_PEAT 0 0',
  'COMMIT',
  'BUILD F20 2 -1',
  'USE F20 ShShShWn',
  'COMMIT',
  'BUILD F25 0 1',
  'COMMIT',
  'USE G12 GpGpGpGpGpWnCo',
  'COMMIT',
  'USE LG1',
  'COMMIT',
  'WORK_CONTRACT G13 PnPn',
  'USE G13 PnPn',
  'COMMIT',
  'USE LW3 Jo',
  'COMMIT',
  'WITH_PRIOR',
  'USE G13 PnPn',
  'COMMIT',
  'USE LG3',
  'COMMIT',
  'WORK_CONTRACT F10 PnPn',
]

const replay = (n: number): GameState =>
  reduce((state: GameState, move: string[]) => reducer(state, move)!, initialState, map(split(' '), take(n, moves)))

const WHITE = 0
const RED = 3

describe('game c857db26: Carpentry builds only on your own land', () => {
  describe('White uses own Carpentry', () => {
    const n = moves.indexOf('USE F10 1 0')
    const s0 = replay(n)

    it('fells a tree only on the land of White', () => {
      const c = control(s0, ['USE', 'F10'])
      expect(c.completion).toStrictEqual([...forestLocations(s0.players![WHITE]), ''])
      expect(c.landscapes).toStrictEqual([WHITE])
    })

    it('then builds only on the land of White', () => {
      const s1 = replay(n + 2) // USE F10 1 0, CONVERT Gn
      expect(moves[n + 2]).toBe('BUILD F03 1 2')
      const c = control(s1, ['BUILD', 'F03'])
      expect(c.completion).toStrictEqual(erectableLocations(BuildingEnum.GrainStorage, s1.players![WHITE]))
      expect(c.completion).toContain('1 2')
      expect(c.landscapes).toStrictEqual([WHITE])
    })
  })

  describe('Red work-contracts the Carpentry of White', () => {
    const s0 = replay(moves.length)

    it('Red is the active player, the Carpentry is on the land of White', () => {
      expect(moves[moves.length - 1]).toBe('WORK_CONTRACT F10 PnPn')
      expect(s0.frame!.activePlayerIndex).toBe(RED)
      expect(control(s0, ['USE']).completion).toStrictEqual(['F10'])
    })

    it('fells a tree only on the land of Red, not White', () => {
      const c = control(s0, ['USE', 'F10'])
      const redForests = forestLocations(s0.players![RED])
      expect(c.completion).toStrictEqual([...redForests, ''])
      expect(c.landscapes).toStrictEqual([RED])
      // White has forests where Red has none, and none of them are offered
      const whiteOnly = without(redForests, forestLocations(s0.players![WHITE]))
      expect(whiteOnly.length > 0).toBe(true)
      whiteOnly.forEach((spot) => expect(c.completion!.includes(spot)).toBe(false))
    })

    it('then builds only on the land of Red', () => {
      const s1 = reducer(s0, ['USE', 'F10', '1', '0'])!
      const buildings = control(s1, ['BUILD']).completion ?? []
      expect(buildings.length > 0).toBe(true)
      buildings.forEach((building) => {
        const c = control(s1, ['BUILD', building])
        expect(c.completion).toStrictEqual(erectableLocations(building as BuildingEnum, s1.players![RED]))
        expect(c.landscapes).toStrictEqual([RED])
      })
    })
  })
})

describe('landscapeScope', () => {
  it('Carpentry, Forest Hut and Printing Office use the land of the active player', () =>
    expect(
      map(landscapeScope, [BuildingEnum.Carpentry, BuildingEnum.ForestHut, BuildingEnum.PrintingOffice])
    ).toStrictEqual([LandscapeScope.Active, LandscapeScope.Active, LandscapeScope.Active]))

  it('a building without coordinates has no scope', () => expect(landscapeScope(BuildingEnum.Shipyard)).toBeUndefined())

  describe('playersForScope', () => {
    const s0 = replay(moves.length) // Red is active
    const forScope = playersForScope(s0)
    it('active: the player who uses the building', () =>
      expect(forScope(LandscapeScope.Active, BuildingEnum.Carpentry)).toStrictEqual([RED]))
    it('owner: the player whose land holds the building', () =>
      expect(forScope(LandscapeScope.Owner, BuildingEnum.Carpentry)).toStrictEqual([WHITE]))
    it('any: every player', () =>
      expect(forScope(LandscapeScope.Any, BuildingEnum.Carpentry)).toStrictEqual([0, 1, 2, 3]))
    it('other: every player except the active player', () =>
      expect(forScope(LandscapeScope.Other, BuildingEnum.Carpentry)).toStrictEqual([0, 1, 2]))
    it('no scope: no landscape', () => expect(forScope(undefined, BuildingEnum.Shipyard)).toStrictEqual([]))
  })
})
