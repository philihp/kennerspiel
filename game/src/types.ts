import { PCGState } from 'pcg'

export enum GameCommandEnum {
  CONFIG = 'CONFIG',
  START = 'START',
  COMMIT = 'COMMIT',
  WORK_CONTRACT = 'WORK_CONTRACT',
  WITH_PRIOR = 'WITH_PRIOR',
  WITH_LAYBROTHER = 'WITH_LAYBROTHER',
  USE = 'USE',
  CUT_PEAT = 'CUT_PEAT',
  FELL_TREES = 'FELL_TREES',
  BUILD = 'BUILD',
  CONVERT = 'CONVERT',
  BUY_PLOT = 'BUY_PLOT',
  BUY_DISTRICT = 'BUY_DISTRICT',
  SETTLE = 'SETTLE',
}

export type GameConfigPlayers = 1 | 2 | 3 | 4
export type GameConfigLength = 'short' | 'long'
// 'flanders' and 'normandy' are the fan-made card sets of issue 2142
export type GameConfigCountry = 'ireland' | 'france' | 'flanders' | 'normandy'
// optional rule variants. 'robbins' and 'robbins!' are solo variants
// where the neutral player also builds during rounds.
export type GameConfigVariant = 'robbins' | 'robbins!'

export type GameCommandConfigParams = {
  players: GameConfigPlayers
  length: GameConfigLength
  country: GameConfigCountry
  variant?: GameConfigVariant
}

export type GameCommandBuyDistrictParams = {
  y: number
  side: 'PLAINS' | 'HILLS'
}
export type GameCommandBuyPlotParams = {
  y: number
  side: 'MOUNTAIN' | 'COAST'
}

export enum PlayerColor {
  Red = 'R',
  Green = 'G',
  Blue = 'B',
  White = 'W',
}

export type GameCommandStartParams = {
  seed?: number
  colors: PlayerColor[]
}

export enum GameStatusEnum {
  SETUP = 'SETUP',
  PLAYING = 'PLAYING',
  FINISHED = 'FINISHED',
}

export enum SettlementRound {
  L = 'L', // landscape
  S = 'S', // starting
  A = 'A',
  B = 'B',
  C = 'C',
  D = 'D',
  E = 'E',
}

export enum LandEnum {
  Hillside = 'H',
  Plains = 'P',
  Coast = 'C',
  Water = 'W',
  Mountain = 'M',
  BelowMountain = '.',
}

export enum ResourceEnum {
  Wood = 'Wo',
  Whiskey = 'Wh',
  Grain = 'Gn',
  Straw = 'Sw',
  Sheep = 'Sh',
  Meat = 'Mt',
  Clay = 'Cl',
  Ceramic = 'Ce', // used to be Pottery/Po
  Peat = 'Pt',
  Coal = 'Co',
  Penny = 'Pn',
  Book = 'Bo',
  Stone = 'Sn',
  Ornament = 'Or',
  Flour = 'Fl',
  Bread = 'Br',
  Grape = 'Gp',
  Wine = 'Wn',
  Nickel = 'Ni',
  Reliquary = 'Rq',
  Malt = 'Ma', // used to be Hops/Ho
  Beer = 'Be',
  BonusPoint = 'Bp',
  Joker = 'Jo', // Use the Joker
}

export enum SettlementEnum {
  ShantyTownR = 'SR1',
  ShantyTownB = 'SB1',
  ShantyTownG = 'SG1',
  ShantyTownW = 'SW1',
  FarmingVillageR = 'SR2',
  FarmingVillageB = 'SB2',
  FarmingVillageG = 'SG2',
  FarmingVillageW = 'SW2',
  MarketTownR = 'SR3',
  MarketTownB = 'SB3',
  MarketTownG = 'SG3',
  MarketTownW = 'SW3',
  FishingVillageR = 'SR4',
  FishingVillageB = 'SB4',
  FishingVillageG = 'SG4',
  FishingVillageW = 'SW4',
  ArtistsColonyR = 'SR5',
  ArtistsColonyB = 'SB5',
  ArtistsColonyG = 'SG5',
  ArtistsColonyW = 'SW5',
  HamletR = 'SR6',
  HamletB = 'SB6',
  HamletG = 'SG6',
  HamletW = 'SW6',
  VillageR = 'SR7',
  VillageB = 'SB7',
  VillageG = 'SG7',
  VillageW = 'SW7',
  HilltopVillageR = 'SR8',
  HilltopVillageB = 'SB8',
  HilltopVillageG = 'SG8',
  HilltopVillageW = 'SW8',
}

export enum BuildingEnum {
  Moor = 'LMO',
  Forest = 'LFO',
  ClayMoundR = 'LR1',
  ClayMoundG = 'LG1',
  ClayMoundB = 'LB1',
  ClayMoundW = 'LW1',
  FarmYardR = 'LR2',
  FarmYardG = 'LG2',
  FarmYardB = 'LB2',
  FarmYardW = 'LW2',
  CloisterOfficeR = 'LR3',
  CloisterOfficeG = 'LG3',
  CloisterOfficeB = 'LB3',
  CloisterOfficeW = 'LW3',
  // Start
  Priory = 'G01',
  CloisterCourtyard = 'G02',
  GrainStorage = 'F03',
  Granary = 'I03',
  Windmill = 'F04',
  Malthouse = 'I04',
  Bakery = 'F05',
  Brewery = 'I05',
  FuelMerchant = 'G06',
  PeatCoalKiln = 'G07',
  Market = 'F08',
  FalseLighthouse = 'I08',
  CloisterGarden = 'F09',
  SpinningMill = 'I09',
  Carpentry = 'F10',
  Cottage = 'I10',
  HarborPromenade = 'F11',
  Houseboat = 'I11',
  StoneMerchant = 'G12',
  BuildersMarket = 'G13',
  // A
  GrapevineA = 'F14',
  SacredSite = 'I14',
  FinancedEstate = 'F15',
  DruidsHouse = 'I15',
  CloisterChapterHouse = 'G16',
  CloisterLibrary = 'F17',
  Scriptorium = 'I17',
  CloisterWorkshop = 'G18',
  Slaughterhouse = 'G19',
  // B
  Inn = 'F20',
  Alehouse = 'I20',
  Winery = 'F21',
  WhiskeyDistillery = 'I21',
  QuarryA = 'G22',
  Bathhouse = 'F23',
  Locutory = 'I23',
  CloisterChurch = 'F24',
  Chapel = 'I24',
  ChamberOfWonders = 'F25',
  Portico = 'I25',
  Shipyard = 'G26',
  // C
  Palace = 'F27',
  GrandManor = 'I27',
  Castle = 'G28',
  QuarryB = 'F29',
  ForestHut = 'I29',
  TownEstate = 'F30',
  Refectory = 'I30',
  GrapevineB = 'F31',
  CoalHarbor = 'I31',
  Calefactory = 'F32',
  FilialChurch = 'I32',
  ShippingCompany = 'F33',
  Cooperage = 'I33',
  // D
  Sacristy = 'G34',
  ForgersWorkshop = 'F35',
  RoundTower = 'I35',
  PilgrimageSite = 'F36',
  Camera = 'I36',
  Dormitory = 'F37',
  Bulwark = 'I37',
  PrintingOffice = 'F38',
  FestivalGround = 'I38',
  Estate = 'G39',
  Hospice = 'F40',
  Guesthouse = 'I40',
  HouseOfTheBrotherhood = 'G41',
  // Flanders (fan-made card set, issue 2142)
  FlandersCloisterCourtyard = 'V01',
  FlandersPeatCoalKiln = 'V02',
  FlandersStoneMerchant = 'V03',
  FlandersWindmillPromenade = 'V04',
  FlandersMaltyHouseboat = 'V05',
  FlandersMarketBakery = 'V06',
  FlandersLighthouseBrewery = 'V07',
  FlandersPriory = 'V08',
  FlandersFuelMerchant = 'V09',
  FlandersCloisterCottage = 'V10',
  FlandersBuildersMarket = 'V11',
  FlandersGranary = 'V12',
  FlandersCarpentersSpinningMill = 'V13',
  FlandersCloisterWorkshop = 'V14',
  FlandersSlaughterhouse = 'V15',
  FlandersGrapevineHouse = 'V16',
  FlandersCloisterScriptorium = 'V17',
  FlandersCloisterChapterhouse = 'V18',
  FlandersSacredEstate = 'V19',
  FlandersQuarry = 'V20',
  FlandersShipyard = 'V21',
  FlandersCloisterChapel = 'V22',
  FlandersBrandywineDistillery = 'V23',
  FlandersAleInn = 'V24',
  FlandersBathLocutory = 'V25',
  FlandersPorticoOfWonders = 'V26',
  FlandersCastle = 'V27',
  FlandersGrandPalace = 'V28',
  FlandersTownRefectory = 'V29',
  FlandersShippingCooperage = 'V30',
  FlandersForestQuarry = 'V31',
  FlandersFilialCalefactory = 'V32',
  FlandersGrapeHarbor = 'V33',
  FlandersHouseOfTheBrotherhood = 'V34',
  FlandersSacristy = 'V35',
  FlandersForgersTower = 'V36',
  FlandersDormitoryOffice = 'V37',
  FlandersFestivalBulwark = 'V38',
  FlandersGuestHospice = 'V39',
  FlandersCameraSite = 'V40',
  FlandersEstate = 'V41',
  // Normandy (fan-made card set, issue 2142)
  NormandyCloisterCourtyard = 'N01',
  NormandyPeatCoalKiln = 'N02',
  NormandyStoneMerchant = 'N03',
  NormandyWindmillPromenade = 'N04',
  NormandyMaltyHouseboat = 'N05',
  NormandyMarketBakery = 'N06',
  NormandyLighthouseBrewery = 'N07',
  NormandyPriory = 'N08',
  NormandyFuelMerchant = 'N09',
  NormandyCloisterCottage = 'N10',
  NormandyBuildersMarket = 'N11',
  NormandyGranary = 'N12',
  NormandyCarpentersSpinningMill = 'N13',
  NormandyCloisterWorkshop = 'N14',
  NormandySlaughterhouse = 'N15',
  NormandyGrapevineHouse = 'N16',
  NormandyCloisterScriptorium = 'N17',
  NormandyCloisterChapterhouse = 'N18',
  NormandySacredEstate = 'N19',
  NormandyQuarry = 'N20',
  NormandyShipyard = 'N21',
  NormandyCloisterChapel = 'N22',
  NormandyBrandywineDistillery = 'N23',
  NormandyAleInn = 'N24',
  NormandyBathLocutory = 'N25',
  NormandyPorticoOfWonders = 'N26',
  NormandyCastle = 'N27',
  NormandyGrandPalace = 'N28',
  NormandyTownRefectory = 'N29',
  NormandyShippingCooperage = 'N30',
  NormandyForestQuarry = 'N31',
  NormandyFilialCalefactory = 'N32',
  NormandyGrapeHarbor = 'N33',
  NormandyHouseOfTheBrotherhood = 'N34',
  NormandySacristy = 'N35',
  NormandyForgersTower = 'N36',
  NormandyDormitoryOffice = 'N37',
  NormandyFestivalBulwark = 'N38',
  NormandyGuestHospice = 'N39',
  NormandyCameraSite = 'N40',
  NormandyEstate = 'N41',
}

export type ErectionEnum = SettlementEnum | BuildingEnum

type UsageOfClergy = {
  usePrior?: boolean
}
export type UsageParamSingle = UsageOfClergy & {
  param: string
}
export type UsageParamDouble = UsageOfClergy & {
  p1: string
  p2: string
}
export type UsageParamCoord = UsageOfClergy & {
  row: number
  col: number
}
export type UsageParamCoords = UsageOfClergy & {
  coords: { row: number; col: number }[]
}

export type GameCommandCutPeatParams = {
  row: number
  col: number
  useJoker: boolean
}

export type GameCommandBuildParams = {
  row: number
  col: number
  building: BuildingEnum
}

export type GameCommandSettleParams = {
  row: number
  col: number
  settlement: SettlementEnum
  resources: string
}

export type GameCommandFellTreesParams = {
  row: number
  col: number
  useJoker: boolean
}

export type Cost = {
  peat?: number
  penny?: number
  clay?: number
  wood?: number
  grain?: number
  sheep?: number
  stone?: number
  flour?: number
  grape?: number
  nickel?: number
  malt?: number
  coal?: number
  book?: number
  ceramic?: number
  whiskey?: number
  straw?: number
  meat?: number
  ornament?: number
  bread?: number
  wine?: number
  beer?: number
  reliquary?: number
}

export type SettlementCost = {
  food: number
  energy: number
}

export type GameCommandConvertParams = Cost

export enum Clergy {
  LayBrother1R = 'LB1R',
  LayBrother2R = 'LB2R',
  PriorR = 'PRIR',
  LayBrother1G = 'LB1G',
  LayBrother2G = 'LB2G',
  PriorG = 'PRIG',
  LayBrother1B = 'LB1B',
  LayBrother2B = 'LB2B',
  PriorB = 'PRIB',
  LayBrother1W = 'LB1W',
  LayBrother2W = 'LB2W',
  PriorW = 'PRIW',
}

export type Tile = [LandEnum?, ErectionEnum?, Clergy?]

// the id of a tile of the Wonders add-on: W01 to W26
export type WonderTile = `W${string}`

export type Tableau = Required<Cost> & {
  color: PlayerColor
  clergy: Clergy[]
  settlements: SettlementEnum[]
  landscape: Tile[][]
  landscapeOffset: number
  wonders: number
  // the tiles of the wonders of this player, in the order the player got them
  wonderTiles?: WonderTile[]
}

export type Rondel = {
  pointingBefore: number
  wood?: number
  clay?: number
  coin?: number
  joker?: number
  grain?: number
  peat?: number
  sheep?: number
  grape?: number
  stone?: number
}

export type RondelToken = 'grain' | 'sheep' | 'clay' | 'coin' | 'wood' | 'joker' | 'peat' | 'grape' | 'stone'

export enum NextUseClergy {
  Any = 'any', // next use can use any clergy, using laybrother first
  OnlyPrior = 'only-prior', // next use must use prior, or it will fail
  Free = 'free', // next use does not move a clergy
}

export type Frame = {
  next: number

  round: number

  // primarily this is ornamental, display the starting player market
  startingPlayer: number

  // also ornamental, however important for triggering end of game in 2p
  settlementRound: SettlementRound

  // activePlayer: this is the player we're waiting input from
  // currentPlayer: this is the player whose turn it is.
  // most of the time, this is going to be the same thing, however sometimes we need
  // input from someone who isn't the current player... I'm thinking like if someone
  // has been work contracted (and they can only give us either "COMMIT" or "WITH_PRIOR")
  currentPlayerIndex: number
  activePlayerIndex: number

  // if this is true, then BUILDs will happen on the neutral board
  neutralBuildingPhase: boolean

  // if this is true, only settlement and conversion will be allowed
  // removing this, settlmeent round should just add settle to bonus actions
  // settling: boolean

  // if this is true (which would be the case in a bonus round), then the prior may be placed on
  // another player's board, and can be placed there even if it is occupied.
  bonusRoundPlacement: boolean

  // consume this first, if a main action is used by:
  // - fell_trees
  // - cut_peat
  // - work_contract
  // - build
  // - use
  mainActionUsed: boolean

  // if that's false, then check this list to see if the player can do the action
  // if they do it, specifically remove that command from this list, which could come from:
  // - locutory (build)
  // - calefactory (cut-peat + fell trees)
  // - castle (settlement)
  // - bullwark (buy_district, buy_plot... which are free, if in this list)
  bonusActions: GameCommandEnum[]

  // player can buy a landscape, but must pay cost
  canBuyLandscape: boolean

  // if mainActionUsed === true and bonusActions === [], "use" still possible, provided...
  // the building is not in this list
  unusableBuildings: BuildingEnum[]
  // AND the building *IS* in this list
  usableBuildings: BuildingEnum[]

  // if the player tried to "use", then this determines if a clergy is placed
  nextUse: NextUseClergy
}

export type GameActionCommit = { command: GameCommandEnum.COMMIT }
export type GameActionConfig = { command: GameCommandEnum.CONFIG; params: GameCommandConfigParams }
export type GameActionConvert = { command: GameCommandEnum.CONVERT; params: GameCommandConvertParams }
export type GameActionStart = { command: GameCommandEnum.START; params: GameCommandStartParams }
export type GameActionCutPeat = { command: GameCommandEnum.CUT_PEAT; params: GameCommandCutPeatParams }
export type GameActionFellTrees = { command: GameCommandEnum.FELL_TREES; params: GameCommandFellTreesParams }
export type GameActionUndefined = undefined
export type GameAction =
  GameActionCommit | GameActionConfig | GameActionStart | GameActionCutPeat | GameActionFellTrees | GameActionUndefined

export type GameState = {
  status: GameStatusEnum
  randGen?: PCGState
  config?: GameCommandConfigParams
  rondel?: Rondel
  wonders?: number
  // the pile of wonder tiles, the next tile is first
  wonderTiles?: WonderTile[]
  players?: Tableau[]
  neutralPlayer?: Tableau
  buildings?: BuildingEnum[]
  plotPurchasePrices?: number[]
  districtPurchasePrices?: number[]
  frame?: Frame
  // robbins solo variant: how many times the neutral player has covered a building
  // because no empty space was left on its heartland
  neutralCovers?: number
}

export type StateReducer = (state: GameState | undefined) => GameState | undefined

export type CostReducer = (cost: Cost | undefined) => Cost | undefined

export type TableauReducer = (state: Tableau | undefined) => Tableau | undefined

export type OrdinalFrame = {
  upkeep?: ((state: GameState | undefined) => GameState | undefined)[]
  next: number
} & Partial<Frame>

export type FrameFlow = Record<number, OrdinalFrame>

// something that occurs automatically between two turns
export type FlowEvent =
  // the production wheel turns
  | 'wheel'
  // the robbins variants roll a die, and move one token back to zero
  | 'roll'
  // each player with no clergy left gets all of them back
  | 'clergy'
  // each player gets the prior back, for the bonus round
  | 'priors'
  // each player gets new settlements
  | 'settlements'
  // the robbins variants put a random building on the neutral player board
  | 'neutral'

export type Flower = {
  round?: number
  player?: PlayerColor
  settle: boolean
  bonus: boolean
  introduced: (BuildingEnum | RondelToken)[]
  // what occurs automatically just before this turn
  events: FlowEvent[]
  // goods that each player gets just before this turn
  income?: Cost
}

export type Score = {
  goods: number
  economic: number
  settlements: number[]
  total: number
}

export type Controls = {
  flow: Flower[]
  active: boolean
  partial?: string[]
  completion?: string[]
  score: Score[]
}
