import { Tableau } from '@kennerspiel/ora'
import { ascend, chain, descend, filter, map, pipe, prop, range, reduce, sortWith, without } from 'ramda'

// The grid of the town. The land of each player is a band of rows on one shared coast.
// A tile of a player (row index i, column index ci) goes to the town cell (col = ci - 2, row = base - i).
// The col of a town cell is the col of an engine command. The row of a command is i - landscapeOffset.
// Draw the cells with the larger col + row first (isometric tileset standard v1).

export const TILE_WIDTH = 256
export const TILE_HEIGHT = 128
// free rows between the lands of two players
export const GAP = 2
export const COLS = range(-2, 7)
const TOP_ROW = 1
const ROWS_BELOW = 4

export type Cell = {
  col: number
  row: number
  land: string
  // the player index and the row index in the landscape of that player. Free land has none.
  pi?: number
  i?: number
  code?: string
  clergy?: string
}

export type Town = {
  bases: number[]
  land: Cell[]
  // all cells, in the order to draw them
  cells: Cell[]
  at: (col: number, row: number) => Cell | undefined
}

type Land = Pick<Tableau, 'landscape' | 'landscapeOffset'>

export const cellKey = (col: number, row: number): string => `${col},${row}`

// the row of the first landscape row of each player
export const basesOf = (players: Land[]): number[] =>
  reduce<Land, number[]>(
    (bases, _player) => {
      const n = bases.length
      return [...bases, n === 0 ? 0 : bases[n - 1] - players[n - 1].landscape.length - GAP]
    },
    [],
    players
  )

const landOf = (players: Land[], bases: number[]): Cell[] =>
  players.flatMap(({ landscape }, pi) =>
    landscape.flatMap((tiles, i) =>
      tiles
        .map(([land, code, clergy], ci) => ({ pi, i, col: ci - 2, row: bases[pi] - i, land, code, clergy }) as Cell)
        .filter(({ land }) => land !== undefined)
    )
  )

// the land of the map where no player has land: water, coast, plains, hillside and mountain
export const wildLand = (col: number, row: number): string => {
  if (col === -2) return 'W'
  if (col === -1) return 'C'
  if (col === 5) return 'H'
  if (col === 6) return Math.abs(row) % 2 === 1 ? '.' : 'M'
  return 'P'
}

const drawOrder = sortWith<Cell>([descend(({ col, row }) => col + row), descend(prop('col'))])

export const townOf = (players: Land[]): Town => {
  const bases = basesOf(players)
  const land = landOf(players, bases)
  const byKey = new Map(map((cell): [string, Cell] => [cellKey(cell.col, cell.row), cell], land))
  const bottom = reduce<Cell, number>((least, { row }) => Math.min(least, row), 0, land) - ROWS_BELOW
  const free = chain(
    (row: number) =>
      pipe(
        filter<number>((col) => !byKey.has(cellKey(col, row))),
        map((col): Cell => ({ col, row, land: wildLand(col, row) }))
      )(COLS),
    range(bottom, TOP_ROW + 1)
  )
  return { bases, land, cells: drawOrder([...land, ...free]), at: (col, row) => byKey.get(cellKey(col, row)) }
}

// the centre of the ground diamond of a cell, in tile pixels
export const centreOf = ({ col, row }: Pick<Cell, 'col' | 'row'>): [number, number] => [
  ((row - col) * TILE_WIDTH) / 2,
  (-(col + row) * TILE_HEIGHT) / 2,
]

// the cell below a point in tile pixels
export const cellAtPoint = (x: number, y: number): [number, number] => {
  const a = x / (TILE_WIDTH / 2)
  const b = -y / (TILE_HEIGHT / 2)
  return [Math.round((b - a) / 2), Math.round((b + a) / 2)]
}

// the "col row" of an engine command for a cell of a player
export const commandAt = (players: Land[], { pi, i, col }: Cell): string =>
  `${col} ${(i ?? 0) - players[pi ?? 0].landscapeOffset}`

export const cellOfCommand = (town: Town, players: Land[], pi: number, at: string): Cell | undefined => {
  const [col, y] = map(Number, at.split(' '))
  return town.at(col, town.bases[pi] - (y + players[pi].landscapeOffset))
}

// The cloister wall goes on each edge of a cloister cell that has no cloister cell on its other side.
// The first list is drawn before the building, and the second list after it.
export const wallsOf = (isCloister: (col: number, row: number) => boolean, { col, row }: Cell): [string[], string[]] =>
  isCloister(col, row)
    ? [
        without([''], [isCloister(col + 1, row) ? '' : 'wall-nw', isCloister(col, row + 1) ? '' : 'wall-ne']),
        without([''], [isCloister(col - 1, row) ? '' : 'wall-se', isCloister(col, row - 1) ? '' : 'wall-sw']),
      ]
    : [[], []]

// the cells with a side on this cell that are land of the same player
export const neighboursOf = (town: Town, { col, row, pi }: Cell): Cell[] =>
  filter(
    (cell: Cell | undefined): cell is Cell => cell !== undefined && cell.pi === pi,
    map(
      ([dc, dr]) => town.at(col + dc, row + dr),
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]
    )
  )

// The settlements of a player in the order in which the engine gives their dwelling points: by row, then by column.
export const settlementCells = (town: Town, pi: number, isSettlement: (code?: string) => boolean): Cell[] =>
  sortWith<Cell>([ascend(({ i }) => i ?? 0), ascend(prop('col'))])(
    filter(({ pi: owner, code }) => owner === pi && isSettlement(code), town.land)
  )

export type Lot = {
  kind: 'district' | 'plot'
  cells: Pick<Cell, 'col' | 'row'>[]
  // the row of the engine command, and the side for a plot
  y: number
  side?: 'COAST' | 'MOUNTAIN'
}

const isFree = (town: Town) => (cells: Pick<Cell, 'col' | 'row'>[]) =>
  cells.every(({ col, row }) => town.at(col, row) === undefined)

// The land that a player can buy at a free cell next to the land of that player: a district is the row directly
// above or below, and a plot is 2 x 2 cells on the coast or the mountain side. The engine makes the final check.
export const lotAt = (town: Town, players: Land[], pi: number, col: number, row: number): Lot | undefined => {
  if (town.at(col, row) !== undefined) return undefined
  const { landscape, landscapeOffset } = players[pi]
  const i = town.bases[pi] - row
  const rows = landscape.length
  const free = isFree(town)
  if (col >= 0 && col <= 4 && (i === -1 || i === rows)) {
    const cells = map((c) => ({ col: c, row }), range(0, 5))
    return free(cells) ? { kind: 'district', cells, y: i - landscapeOffset } : undefined
  }
  if ((col < 0 || col > 4) && i >= -1 && i <= rows) {
    const top = Math.min(Math.max(i, -1), rows - 1)
    const cols = col < 0 ? [-2, -1] : [5, 6]
    const cells = chain((d: number) => map((c) => ({ col: c, row: town.bases[pi] - top - d }), cols), [0, 1])
    return free(cells)
      ? { kind: 'plot', cells, y: top - landscapeOffset, side: col < 0 ? 'COAST' : 'MOUNTAIN' }
      : undefined
  }
  return undefined
}
