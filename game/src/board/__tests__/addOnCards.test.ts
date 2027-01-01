import { filter, keys, length, map, pipe, reduce, split, uniq } from 'ramda'
import { describe, it, expect } from '../../testHelpers'
import { BuildingEnum, GameCommandConfigParams, GameState, LandEnum, SettlementRound } from '../../types'
import { initialState } from '../../state'
import { reducer } from '../../reducer'
import { ADD_ON_CARDS, addOnRoundBuildings, isAddOnBuilding } from '../addOnCards'
import { costForBuilding, isCloisterBuilding, roundBuildings } from '../buildings'
import { pointsForBuilding, pointsForDwelling, terrainForErection } from '../erections'
import { introduceGrapeToken } from '../rondel'

const ROUNDS = [SettlementRound.S, SettlementRound.A, SettlementRound.B, SettlementRound.C, SettlementRound.D]

const deckSizes = (config: GameCommandConfigParams): number[] =>
  map((round) => length(roundBuildings(config, round)), ROUNDS)

const play = reduce<string, GameState | undefined>(
  (state, command) => state && reducer(state, split(' ', command)),
  initialState
)

const idsWith = (prefix: string): string[] => filter((id: string) => id.startsWith(prefix), keys(ADD_ON_CARDS))

describe('board/addOnCards', () => {
  describe('ADD_ON_CARDS', () => {
    it('has 41 cards for each country, with different ids', () => {
      expect(length(idsWith('V'))).toBe(41)
      expect(length(idsWith('N'))).toBe(41)
      expect(pipe(keys, uniq, length)(ADD_ON_CARDS)).toBe(82)
    })
    it('has 14 cloister buildings in Flanders and 13 in Normandy', () => {
      expect(length(filter(isCloisterBuilding, idsWith('V') as BuildingEnum[]))).toBe(14)
      expect(length(filter(isCloisterBuilding, idsWith('N') as BuildingEnum[]))).toBe(13)
    })
  })

  describe('isAddOnBuilding', () => {
    it('is true for a Flanders card and a Normandy card', () => {
      expect(isAddOnBuilding(BuildingEnum.FlandersCastle)).toBe(true)
      expect(isAddOnBuilding(BuildingEnum.NormandyCastle)).toBe(true)
    })
    it('is false for a base game card and for nothing', () => {
      expect(isAddOnBuilding(BuildingEnum.Castle)).toBe(false)
      expect(isAddOnBuilding(undefined)).toBe(false)
    })
  })

  describe('card values', () => {
    it('gives the cost printed on the card', () => {
      expect(costForBuilding(BuildingEnum.FlandersGrandPalace)).toStrictEqual({ penny: 20 })
      expect(costForBuilding(BuildingEnum.NormandyGrandPalace)).toStrictEqual({ penny: 25 })
      expect(costForBuilding(BuildingEnum.FlandersShippingCooperage)).toStrictEqual({ wood: 2, straw: 3 })
      expect(costForBuilding(BuildingEnum.NormandyCastle)).toStrictEqual({ wood: 6, stone: 6 })
    })
    it('gives the economic value and the dwelling value', () => {
      expect(pointsForBuilding(BuildingEnum.FlandersSlaughterhouse)).toBe(10)
      expect(pointsForDwelling(BuildingEnum.FlandersSlaughterhouse)).toBe(-4)
      expect(pointsForBuilding(BuildingEnum.NormandyGrandPalace)).toBe(20)
      expect(pointsForDwelling(BuildingEnum.NormandyGrandPalace)).toBe(9)
      expect(pointsForBuilding(BuildingEnum.FlandersPorticoOfWonders)).toBe(0)
    })
    it('gives the terrain', () => {
      expect(terrainForErection(BuildingEnum.FlandersMaltyHouseboat)).toStrictEqual([LandEnum.Water, LandEnum.Coast])
      expect(terrainForErection(BuildingEnum.NormandyQuarry)).toStrictEqual([LandEnum.Mountain])
      expect(terrainForErection(BuildingEnum.FlandersForgersTower)).toStrictEqual([
        LandEnum.Hillside,
        LandEnum.Mountain,
      ])
      expect(terrainForErection(BuildingEnum.NormandyForgersTower)).toStrictEqual([
        LandEnum.Coast,
        LandEnum.Plains,
        LandEnum.Hillside,
      ])
    })
    it('knows the cloister buildings', () => {
      expect(isCloisterBuilding(BuildingEnum.FlandersDormitoryOffice)).toBe(true)
      expect(isCloisterBuilding(BuildingEnum.NormandyDormitoryOffice)).toBe(false)
      expect(isCloisterBuilding(BuildingEnum.FlandersGuestHospice)).toBe(false)
      expect(isCloisterBuilding(BuildingEnum.NormandyGuestHospice)).toBe(true)
    })
  })

  describe('roundBuildings', () => {
    it('uses only the cards without a mark with 2 players', () => {
      expect(deckSizes({ country: 'flanders', players: 2, length: 'long' })).toStrictEqual([7, 4, 4, 4, 5])
      expect(deckSizes({ country: 'normandy', players: 2, length: 'long' })).toStrictEqual([7, 4, 4, 4, 5])
    })
    it('adds the cards marked 3+ with 3 players', () => {
      expect(deckSizes({ country: 'flanders', players: 3, length: 'long' })).toStrictEqual([10, 5, 5, 6, 7])
    })
    it('uses all cards with 4 players and in the solo game', () => {
      expect(deckSizes({ country: 'normandy', players: 4, length: 'long' })).toStrictEqual([13, 6, 7, 7, 8])
      expect(deckSizes({ country: 'flanders', players: 1, length: 'long' })).toStrictEqual([13, 6, 7, 7, 8])
    })
    it('does not mix the countries', () => {
      expect(addOnRoundBuildings({ country: 'flanders', players: 2, length: 'long' }, SettlementRound.B)).toStrictEqual(
        [
          BuildingEnum.FlandersQuarry,
          BuildingEnum.FlandersShipyard,
          BuildingEnum.FlandersCloisterChapel,
          BuildingEnum.FlandersBrandywineDistillery,
        ]
      )
      expect(addOnRoundBuildings({ country: 'france', players: 4, length: 'long' }, SettlementRound.S)).toStrictEqual(
        []
      )
    })
  })

  describe('game setup', () => {
    it('accepts CONFIG and START for the two countries', () => {
      const flanders = play(['CONFIG 2 flanders long', 'START 42 R B'])
      expect(flanders?.config?.country).toBe('flanders')
      expect(flanders?.buildings).toStrictEqual(
        roundBuildings({ country: 'flanders', players: 2, length: 'long' }, SettlementRound.S)
      )
      const normandy = play(['CONFIG 4 normandy short', 'START 42 R G B W'])
      expect(normandy?.config?.country).toBe('normandy')
      expect(length(normandy?.buildings ?? [])).toBe(13)
    })
    it('has the grape token on the rondel, as France does', () => {
      const s0 = play(['CONFIG 2 normandy long', 'START 42 R B'])!
      expect(s0.rondel?.grape).toBeUndefined()
      expect(introduceGrapeToken(s0)?.rondel?.grape).toBe(s0.rondel?.pointingBefore)
    })
    it('does not accept USE of a card that has no action yet', () => {
      const s0 = play(['CONFIG 2 flanders long', 'START 42 R B'])!
      expect(reducer(s0, ['USE', BuildingEnum.FlandersPeatCoalKiln])).toBeUndefined()
    })
  })
})
