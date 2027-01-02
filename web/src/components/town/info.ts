import { ErectionEnum, LandEnum, PlayerColor, SettlementEnum } from '@kennerspiel/ora/dist/types'
import { costForBuilding, isCloisterBuilding, isSettlement } from '@kennerspiel/ora/dist/board/buildings'
import { pointsForBuilding, pointsForDwelling, terrainForErection } from '@kennerspiel/ora/dist/board/erections'
import { costForSettlement } from '@kennerspiel/ora/dist/board/settlements'
import { all, countBy, filter, identity, join, map, pipe, toPairs } from 'ramda'
import { buildingName } from '../buildingName'
import { ACTION_TEXT } from './actionText'
import tileset from './tileset.json'

// What the town view shows for each code of the engine. The rules stay in the engine: this only reads them.

type TileData = { name: string; kind: string; on?: string; height?: number; door?: unknown; cloister?: boolean }

const CODES = tileset.codes as Record<string, string>
const TILES = tileset.tiles as unknown as Record<string, TileData>

export const SEAT: Record<PlayerColor, { name: string; fill: string }> = {
  [PlayerColor.Red]: { name: 'Red', fill: '#c8452f' },
  [PlayerColor.Green]: { name: 'Green', fill: '#4f9a3a' },
  [PlayerColor.Blue]: { name: 'Blue', fill: '#3b7fc4' },
  [PlayerColor.White]: { name: 'White', fill: '#f4f1e8' },
}

// the seat of a clergy code or of a coloured building code: the last letter
export const seatOfClergy = (clergy: string) => SEAT[clergy.slice(-1) as PlayerColor]
export const isPrior = (clergy: string): boolean => clergy.startsWith('PRI')

// the goods of a cost, with the resource code that names the picture of each
export const GOODS: Record<string, string> = {
  wood: 'Wo',
  whiskey: 'Wh',
  grain: 'Gn',
  straw: 'Sw',
  sheep: 'Sh',
  meat: 'Mt',
  clay: 'Cl',
  ceramic: 'Ce',
  peat: 'Pt',
  coal: 'Co',
  penny: 'Pn',
  book: 'Bo',
  stone: 'Sn',
  ornament: 'Or',
  flour: 'Fl',
  bread: 'Br',
  grape: 'Gp',
  wine: 'Wn',
  nickel: 'Ni',
  reliquary: 'Rq',
  malt: 'Ma',
  beer: 'Be',
}

const GOOD_WORDS: Record<string, string> = {
  Wo: 'wood',
  Wh: 'whiskey',
  Gn: 'grain',
  Sw: 'straw',
  Sh: 'sheep',
  Mt: 'meat',
  Cl: 'clay',
  Ce: 'ceramic',
  Pt: 'peat',
  Co: 'coal',
  Pn: 'coin',
  Bo: 'book',
  Sn: 'stone',
  Or: 'ornament',
  Fl: 'flour',
  Br: 'bread',
  Gp: 'grape',
  Wn: 'wine',
  Ni: '5-coin',
  Rq: 'reliquary',
  Ma: 'malt',
  Be: 'beer',
  Bp: 'bonus point',
  Jo: 'the joker token',
}

export const TERRAIN: Record<string, { name: string; fill: string }> = {
  [LandEnum.Plains]: { name: 'Plains', fill: '#8fc65a' },
  [LandEnum.Coast]: { name: 'Coast', fill: '#ecd9a0' },
  [LandEnum.Hillside]: { name: 'Hillside', fill: '#5f9c45' },
  [LandEnum.Mountain]: { name: 'Mountain', fill: '#a9a39a' },
  [LandEnum.Water]: { name: 'Water', fill: '#6db7e0' },
}

export type Info = {
  code: string
  // the id of the tile picture. Some codes have no picture yet.
  tile?: string
  name: string
  settlement: boolean
  cloister: boolean
  // a forest or a moor: it has no points
  feature: boolean
  height: number
  cost: [string, number][]
  terrain: string[]
  shield: number
  dwelling: number
  action?: string
}

const positive = filter(([, amount]: [string, number]) => amount > 0)

const costOf = (code: string): [string, number][] =>
  positive(
    toPairs(
      isSettlement(code as ErectionEnum) ? costForSettlement(code as SettlementEnum) : costForBuilding(code as never)
    ) as [string, number][]
  )

// the ground tile of a land code, and the tile of a building code
export const tileOfLand = (land: string): string | undefined => CODES[land]

const read = (code: string): Info => {
  const tile = CODES[code] !== undefined && TILES[CODES[code]] !== undefined ? CODES[code] : undefined
  const erection = code as ErectionEnum
  const settlement = isSettlement(erection)
  return {
    code,
    tile,
    name: buildingName(code) ?? (tile ? TILES[tile].name : code),
    settlement,
    cloister: isCloisterBuilding(erection),
    feature: code === 'LFO' || code === 'LMO',
    height: tile ? (TILES[tile].height ?? 1) : 1,
    cost: costOf(code),
    terrain: terrainForErection(erection),
    shield: pointsForBuilding(erection),
    dwelling: pointsForDwelling(erection),
    action: settlement ? undefined : ACTION_TEXT[CODES[code] ?? code],
  }
}

const known = new Map<string, Info>()

// the info of a code does not change, so each code is read from the engine one time
// a code that the engine does not know, such as the empty code of a cell with no building
const none = (code: string): Info => ({
  code,
  name: code,
  settlement: false,
  cloister: false,
  feature: false,
  height: 0,
  cost: [],
  terrain: [],
  shield: 0,
  dwelling: 0,
})

export const infoOf = (code: string): Info => {
  const info = known.get(code) ?? (buildingName(code) === undefined ? none(code) : read(code))
  known.set(code, info)
  return info
}

const isCoordinate = (token: string): boolean => /^-?\d+$/.test(token)
const sentence = (word: string): string => word.charAt(0) + word.slice(1).toLowerCase().replace(/_/g, ' ')
const pairsOf = (token: string): string[] => token.match(/[A-Z][a-z]/g) ?? []
const isGoods = (token: string): boolean =>
  token !== '' && join('', pairsOf(token)) === token && all((pair) => GOOD_WORDS[pair] !== undefined, pairsOf(token))

const goodsText = pipe(
  pairsOf,
  countBy<string>(identity),
  (counts) => toPairs(counts) as [string, number][],
  map(([pair, count]) => (pair === 'Jo' ? `with ${GOOD_WORDS[pair]}` : `${count} ${GOOD_WORDS[pair]}`)),
  join(', ')
)

// plain words for one token of a command
export const prettyToken = (token: string): string => {
  if (token === '') return 'Do it now'
  if (isGoods(token)) return goodsText(token)
  return buildingName(token) ?? sentence(token)
}

// plain words for a full command, without the coordinates
export const sayCommand = (command: string): string => {
  const [verb, ...rest] = filter((token) => token !== '', command.split('#')[0].split(' '))
  return join(' ', [
    sentence(verb ?? ''),
    ...map(
      prettyToken,
      filter((token: string) => !isCoordinate(token), rest)
    ),
  ])
}
