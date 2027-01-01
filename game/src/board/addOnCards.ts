import { filter, has, keys, propOr } from 'ramda'
import { BuildingEnum, Cost, ErectionEnum, GameCommandConfigParams, LandEnum, SettlementRound } from '../types'

// Card data of the fan-made "Flanders and Normandy" card set (issue 2142).
// Flanders ids are V01 to V41 (F is France), Normandy ids are N01 to N41.
// The number is the number printed on the card.

export type AddOnCard = {
  cost: Cost
  economic: number
  dwelling: number
  terrain: LandEnum[]
  cloister: boolean
  round: SettlementRound
  // the smallest number of players that uses the card
  players: 1 | 3 | 4
}

const COAST_PLAINS_HILLSIDE = [LandEnum.Coast, LandEnum.Plains, LandEnum.Hillside]

const card = (
  cost: Cost,
  economic: number,
  dwelling: number,
  terrain: LandEnum[],
  cloister: boolean,
  round: SettlementRound,
  players: 1 | 3 | 4
): AddOnCard => ({ cost, economic, dwelling, terrain, cloister, round, players })

export const ADD_ON_CARDS = {
  [BuildingEnum.FlandersCloisterCourtyard]: card({ wood: 2 }, 4, 4, COAST_PLAINS_HILLSIDE, true, SettlementRound.S, 1),
  [BuildingEnum.FlandersPeatCoalKiln]: card({ clay: 1 }, 4, -2, COAST_PLAINS_HILLSIDE, false, SettlementRound.S, 1),
  [BuildingEnum.FlandersStoneMerchant]: card({ wood: 1 }, 6, 1, COAST_PLAINS_HILLSIDE, false, SettlementRound.S, 1),
  [BuildingEnum.FlandersWindmillPromenade]: card(
    { wood: 3, clay: 2 },
    4,
    7,
    [LandEnum.Coast, LandEnum.Hillside],
    false,
    SettlementRound.S,
    1
  ),
  [BuildingEnum.FlandersMaltyHouseboat]: card(
    { clay: 2 },
    5,
    4,
    [LandEnum.Water, LandEnum.Coast],
    false,
    SettlementRound.S,
    1
  ),
  [BuildingEnum.FlandersMarketBakery]: card(
    { clay: 2, stone: 2 },
    4,
    8,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.S,
    1
  ),
  [BuildingEnum.FlandersLighthouseBrewery]: card(
    { stone: 2, straw: 1 },
    8,
    6,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.S,
    1
  ),
  [BuildingEnum.FlandersPriory]: card({ wood: 1, clay: 1 }, 3, 5, COAST_PLAINS_HILLSIDE, true, SettlementRound.S, 3),
  [BuildingEnum.FlandersFuelMerchant]: card(
    { clay: 1, straw: 1 },
    5,
    2,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.S,
    3
  ),
  [BuildingEnum.FlandersCloisterCottage]: card({ penny: 4 }, 3, 3, COAST_PLAINS_HILLSIDE, true, SettlementRound.S, 3),
  [BuildingEnum.FlandersBuildersMarket]: card({ clay: 2 }, 6, 1, COAST_PLAINS_HILLSIDE, false, SettlementRound.S, 4),
  [BuildingEnum.FlandersGranary]: card({ wood: 1 }, 3, 3, COAST_PLAINS_HILLSIDE, false, SettlementRound.S, 4),
  [BuildingEnum.FlandersCarpentersSpinningMill]: card(
    { wood: 3, clay: 1 },
    4,
    2,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.S,
    4
  ),
  [BuildingEnum.FlandersCloisterWorkshop]: card({ wood: 3 }, 7, 2, COAST_PLAINS_HILLSIDE, true, SettlementRound.A, 1),
  [BuildingEnum.FlandersSlaughterhouse]: card(
    { wood: 2, clay: 2 },
    10,
    -4,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.A,
    1
  ),
  [BuildingEnum.FlandersGrapevineHouse]: card(
    { wood: 1, stone: 1 },
    4,
    6,
    [LandEnum.Coast, LandEnum.Hillside],
    false,
    SettlementRound.A,
    1
  ),
  [BuildingEnum.FlandersCloisterScriptorium]: card(
    { stone: 1, straw: 2 },
    7,
    7,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.A,
    1
  ),
  [BuildingEnum.FlandersCloisterChapterhouse]: card(
    { clay: 4, straw: 1 },
    3,
    5,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.A,
    3
  ),
  [BuildingEnum.FlandersSacredEstate]: card(
    { clay: 1, stone: 1 },
    3,
    6,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.A,
    4
  ),
  [BuildingEnum.FlandersQuarry]: card({ penny: 6 }, 8, -3, [LandEnum.Mountain], false, SettlementRound.B, 1),
  [BuildingEnum.FlandersShipyard]: card({ clay: 4, stone: 2 }, 15, -2, [LandEnum.Coast], false, SettlementRound.B, 1),
  [BuildingEnum.FlandersCloisterChapel]: card(
    { clay: 3, stone: 2 },
    12,
    8,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.B,
    1
  ),
  [BuildingEnum.FlandersBrandywineDistillery]: card(
    { clay: 2, straw: 2 },
    5,
    5,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.B,
    1
  ),
  [BuildingEnum.FlandersAleInn]: card({ wood: 2, straw: 1 }, 4, 6, COAST_PLAINS_HILLSIDE, false, SettlementRound.B, 3),
  [BuildingEnum.FlandersBathLocutory]: card(
    { wood: 2, stone: 2 },
    2,
    5,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.B,
    4
  ),
  [BuildingEnum.FlandersPorticoOfWonders]: card(
    { wood: 1, clay: 1 },
    0,
    6,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.B,
    4
  ),
  [BuildingEnum.FlandersCastle]: card(
    { wood: 5, stone: 4 },
    13,
    7,
    [LandEnum.Hillside, LandEnum.Mountain],
    false,
    SettlementRound.C,
    1
  ),
  [BuildingEnum.FlandersGrandPalace]: card(
    { penny: 20 },
    25,
    6,
    [LandEnum.Hillside, LandEnum.Mountain],
    false,
    SettlementRound.C,
    1
  ),
  [BuildingEnum.FlandersTownRefectory]: card(
    { clay: 3, stone: 1 },
    5,
    5,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.C,
    1
  ),
  [BuildingEnum.FlandersShippingCooperage]: card(
    { wood: 2, straw: 3 },
    8,
    3,
    [LandEnum.Coast],
    false,
    SettlementRound.C,
    1
  ),
  [BuildingEnum.FlandersForestQuarry]: card(
    { penny: 5, straw: 1 },
    3,
    -2,
    [LandEnum.Hillside, LandEnum.Mountain],
    false,
    SettlementRound.C,
    3
  ),
  [BuildingEnum.FlandersFilialCalefactory]: card(
    { wood: 3, clay: 3 },
    6,
    5,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.C,
    3
  ),
  [BuildingEnum.FlandersGrapeHarbor]: card({ wood: 1, stone: 1 }, 9, 4, [LandEnum.Coast], false, SettlementRound.C, 4),
  [BuildingEnum.FlandersHouseOfTheBrotherhood]: card(
    { clay: 2, stone: 2 },
    3,
    3,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.D,
    1
  ),
  [BuildingEnum.FlandersSacristy]: card(
    { stone: 3, straw: 2 },
    8,
    7,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.D,
    1
  ),
  [BuildingEnum.FlandersForgersTower]: card(
    { clay: 2, stone: 3 },
    5,
    2,
    [LandEnum.Hillside, LandEnum.Mountain],
    false,
    SettlementRound.D,
    1
  ),
  [BuildingEnum.FlandersDormitoryOffice]: card({ clay: 3 }, 5, 5, COAST_PLAINS_HILLSIDE, true, SettlementRound.D, 1),
  [BuildingEnum.FlandersFestivalBulwark]: card({ penny: 10 }, 6, 6, COAST_PLAINS_HILLSIDE, false, SettlementRound.D, 1),
  [BuildingEnum.FlandersGuestHospice]: card(
    { wood: 2, straw: 1 },
    6,
    4,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.D,
    3
  ),
  [BuildingEnum.FlandersCameraSite]: card(
    { penny: 4, clay: 2 },
    4,
    5,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.D,
    3
  ),
  [BuildingEnum.FlandersEstate]: card({ wood: 2, stone: 2 }, 5, 6, COAST_PLAINS_HILLSIDE, false, SettlementRound.D, 4),
  [BuildingEnum.NormandyCloisterCourtyard]: card({ wood: 2 }, 4, 4, COAST_PLAINS_HILLSIDE, true, SettlementRound.S, 1),
  [BuildingEnum.NormandyPeatCoalKiln]: card({ clay: 1 }, 4, -2, COAST_PLAINS_HILLSIDE, false, SettlementRound.S, 1),
  [BuildingEnum.NormandyStoneMerchant]: card({ wood: 1 }, 6, 2, COAST_PLAINS_HILLSIDE, false, SettlementRound.S, 1),
  [BuildingEnum.NormandyWindmillPromenade]: card(
    { wood: 3, clay: 2 },
    10,
    4,
    [LandEnum.Coast, LandEnum.Hillside],
    false,
    SettlementRound.S,
    1
  ),
  [BuildingEnum.NormandyMaltyHouseboat]: card(
    { clay: 1, straw: 1 },
    4,
    6,
    [LandEnum.Water, LandEnum.Coast],
    false,
    SettlementRound.S,
    1
  ),
  [BuildingEnum.NormandyMarketBakery]: card(
    { stone: 2, straw: 1 },
    5,
    5,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.S,
    1
  ),
  [BuildingEnum.NormandyLighthouseBrewery]: card(
    { stone: 2, straw: 1 },
    7,
    5,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.S,
    1
  ),
  [BuildingEnum.NormandyPriory]: card({ wood: 1, clay: 1 }, 3, 4, COAST_PLAINS_HILLSIDE, true, SettlementRound.S, 3),
  [BuildingEnum.NormandyFuelMerchant]: card(
    { clay: 1, straw: 1 },
    5,
    2,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.S,
    3
  ),
  [BuildingEnum.NormandyCloisterCottage]: card(
    { stone: 1, straw: 1 },
    4,
    1,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.S,
    3
  ),
  [BuildingEnum.NormandyBuildersMarket]: card({ clay: 2 }, 6, 1, COAST_PLAINS_HILLSIDE, false, SettlementRound.S, 4),
  [BuildingEnum.NormandyGranary]: card({ wood: 1, straw: 1 }, 3, 3, COAST_PLAINS_HILLSIDE, false, SettlementRound.S, 4),
  [BuildingEnum.NormandyCarpentersSpinningMill]: card(
    { wood: 2, straw: 1 },
    5,
    4,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.S,
    4
  ),
  [BuildingEnum.NormandyCloisterWorkshop]: card(
    { wood: 3, stone: 1 },
    5,
    5,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.A,
    1
  ),
  [BuildingEnum.NormandySlaughterhouse]: card(
    { wood: 2, clay: 2 },
    7,
    -1,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.A,
    1
  ),
  [BuildingEnum.NormandyGrapevineHouse]: card(
    { wood: 1, clay: 2 },
    4,
    6,
    [LandEnum.Coast, LandEnum.Hillside],
    false,
    SettlementRound.A,
    1
  ),
  [BuildingEnum.NormandyCloisterScriptorium]: card(
    { wood: 2, stone: 1 },
    5,
    5,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.A,
    1
  ),
  [BuildingEnum.NormandyCloisterChapterhouse]: card(
    { clay: 3, straw: 1 },
    3,
    3,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.A,
    3
  ),
  [BuildingEnum.NormandySacredEstate]: card(
    { clay: 1, stone: 1 },
    4,
    6,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.A,
    4
  ),
  [BuildingEnum.NormandyQuarry]: card({ penny: 5 }, 5, -2, [LandEnum.Mountain], false, SettlementRound.B, 1),
  [BuildingEnum.NormandyShipyard]: card({ clay: 4, stone: 1 }, 15, -2, [LandEnum.Coast], false, SettlementRound.B, 1),
  [BuildingEnum.NormandyCloisterChapel]: card(
    { clay: 4, stone: 3 },
    10,
    9,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.B,
    1
  ),
  [BuildingEnum.NormandyBrandywineDistillery]: card(
    { clay: 2, straw: 2 },
    5,
    5,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.B,
    1
  ),
  [BuildingEnum.NormandyAleInn]: card({ wood: 2, stone: 1 }, 4, 6, COAST_PLAINS_HILLSIDE, false, SettlementRound.B, 3),
  [BuildingEnum.NormandyBathLocutory]: card(
    { wood: 3, straw: 2 },
    3,
    4,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.B,
    4
  ),
  [BuildingEnum.NormandyPorticoOfWonders]: card({ clay: 2 }, 1, 5, COAST_PLAINS_HILLSIDE, false, SettlementRound.B, 4),
  [BuildingEnum.NormandyCastle]: card(
    { wood: 6, stone: 6 },
    17,
    8,
    [LandEnum.Hillside, LandEnum.Mountain],
    false,
    SettlementRound.C,
    1
  ),
  [BuildingEnum.NormandyGrandPalace]: card(
    { penny: 25 },
    20,
    9,
    [LandEnum.Hillside, LandEnum.Mountain],
    false,
    SettlementRound.C,
    1
  ),
  [BuildingEnum.NormandyTownRefectory]: card(
    { clay: 2, stone: 1 },
    5,
    5,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.C,
    1
  ),
  [BuildingEnum.NormandyShippingCooperage]: card(
    { wood: 2, clay: 2 },
    8,
    3,
    [LandEnum.Coast],
    false,
    SettlementRound.C,
    1
  ),
  [BuildingEnum.NormandyForestQuarry]: card(
    { clay: 1, straw: 1 },
    4,
    -3,
    [LandEnum.Hillside, LandEnum.Mountain],
    false,
    SettlementRound.C,
    3
  ),
  [BuildingEnum.NormandyFilialCalefactory]: card(
    { wood: 3, clay: 4 },
    5,
    4,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.C,
    3
  ),
  [BuildingEnum.NormandyGrapeHarbor]: card({ wood: 1, stone: 1 }, 11, 1, [LandEnum.Coast], false, SettlementRound.C, 4),
  [BuildingEnum.NormandyHouseOfTheBrotherhood]: card(
    { clay: 1, stone: 1 },
    3,
    3,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.D,
    1
  ),
  [BuildingEnum.NormandySacristy]: card(
    { stone: 3, straw: 2 },
    10,
    6,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.D,
    1
  ),
  [BuildingEnum.NormandyForgersTower]: card(
    { clay: 1, stone: 2 },
    5,
    5,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.D,
    1
  ),
  [BuildingEnum.NormandyDormitoryOffice]: card(
    { wood: 1, stone: 1 },
    3,
    4,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.D,
    1
  ),
  [BuildingEnum.NormandyFestivalBulwark]: card(
    { wood: 2, clay: 4 },
    6,
    7,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.D,
    1
  ),
  [BuildingEnum.NormandyGuestHospice]: card(
    { wood: 3, straw: 1 },
    7,
    6,
    COAST_PLAINS_HILLSIDE,
    true,
    SettlementRound.D,
    3
  ),
  [BuildingEnum.NormandyCameraSite]: card(
    { penny: 4, clay: 2 },
    4,
    5,
    COAST_PLAINS_HILLSIDE,
    false,
    SettlementRound.D,
    3
  ),
  [BuildingEnum.NormandyEstate]: card({ wood: 2, stone: 2 }, 5, 6, COAST_PLAINS_HILLSIDE, false, SettlementRound.D, 4),
} as const satisfies Partial<Record<BuildingEnum, AddOnCard>>

export type AddOnBuilding = keyof typeof ADD_ON_CARDS

export const isAddOnBuilding = (building?: ErectionEnum): building is AddOnBuilding =>
  building !== undefined && has(building, ADD_ON_CARDS)

export const addOnCard = (building: AddOnBuilding): AddOnCard => ADD_ON_CARDS[building]

const ADD_ON_BUILDINGS = keys(ADD_ON_CARDS) as AddOnBuilding[]

const COUNTRY_PREFIX: Partial<Record<GameCommandConfigParams['country'], string>> = {
  flanders: 'V',
  normandy: 'N',
}

// With 2 players only the cards without a mark are in the game, with 3 players
// also the cards marked "3+". The solo game and the game with 4 players use
// all cards.
const isInDeck =
  ({ country, players }: GameCommandConfigParams, round: SettlementRound) =>
  (building: AddOnBuilding): boolean =>
    building.startsWith(propOr('?', country, COUNTRY_PREFIX)) &&
    addOnCard(building).round === round &&
    (players === 1 || addOnCard(building).players <= players)

export const addOnRoundBuildings = (config: GameCommandConfigParams, round: SettlementRound): BuildingEnum[] =>
  filter(isInDeck(config, round), ADD_ON_BUILDINGS)
