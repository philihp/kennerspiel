import { ascend, chain, filter, map, range, sortWith } from 'ramda'
import { Cell, TILE_HEIGHT, TILE_WIDTH } from './layout'
import scatter from './scatter.json'

// The land of an empty cell is made from the place of the cell, so that no two cells look the same.
// A cell has 10 x 10 units: x goes to the lower right, y goes to the lower left, (0, 0) is the far corner.
// All cells share one map of woods and meadows (noise on the place in the town), so a wood can go across cells.
// The same town gives the same land each time: there is no random source, only the place.

export type Prop = { name: string; x: number; y: number; scale: number; small: boolean }
// surface = the id of the tile below the things. An empty text means no tile.
export type Scenery = { surface: string; props: Prop[] }
type Near = (col: number, row: number) => Pick<Cell, 'land' | 'code'> | undefined

const UNITS = 10
const GRID = 8
const STEP = UNITS / GRID
const LIFT: Record<string, number[][]> = scatter.lift
const LANDS: Record<string, string> = { P: 'plains', H: 'hillside', C: 'coast' }
// plains that no player owns have no lane: the open country goes over the whole cell
const landOf = ({ land, pi }: Pick<Cell, 'land' | 'pi'>): string | undefined =>
  land === 'P' && pi === undefined ? 'wild' : LANDS[land]

const mixBits = (n: number): number => {
  const a = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  const b = Math.imul(a ^ (a >>> 15), 0x846ca68b)
  return (b ^ (b >>> 16)) >>> 0
}
// a number from 0 to 1 for a point of a lattice
export const hash = (a: number, b: number, seed: number): number =>
  mixBits(Math.imul(a, 0x1f123bb5) ^ Math.imul(b, 0x5f356495) ^ Math.imul(seed + 1, 0x9e3779b1)) / 4294967296

const ease = (t: number): number => t * t * (3 - 2 * t)
const clamp = (v: number): number => Math.max(0, Math.min(1, v))
const fade = (from: number, to: number, v: number): number => ease(clamp((v - from) / (to - from)))

// smooth noise from 0 to 1
export const noise = (x: number, y: number, seed: number): number => {
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const [u, v] = [ease(x - i), ease(y - j)]
  const top = hash(i, j, seed) * (1 - u) + hash(i + 1, j, seed) * u
  const bottom = hash(i, j + 1, seed) * (1 - u) + hash(i + 1, j + 1, seed) * u
  return top * (1 - v) + bottom * v
}

// the height of the surface in pixels at a point of the cell
export const liftAt = (grid: number[] | undefined, x: number, y: number): number => {
  if (grid === undefined) return 0
  const [a, b] = [clamp(x / UNITS) * 20, clamp(y / UNITS) * 20]
  const [i, j] = [Math.min(19, Math.floor(a)), Math.min(19, Math.floor(b))]
  const at = (di: number, dj: number) => grid[(i + di) * 21 + j + dj]
  const [u, v] = [a - i, b - j]
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}

const AROUND = chain((dc: number) => map((dr: number): [number, number] => [dc, dr], [-1, 0, 1]), [-1, 0, 1])

// The distance in units from a point of a cell to the nearest cell around it that passes the test. The next cell with
// a larger col is at the side x = 0, and the next cell with a larger row is at the side y = 0.
const distanceTo =
  (near: Near, { col, row }: Pick<Cell, 'col' | 'row'>, test: (cell: Pick<Cell, 'land' | 'code'>) => boolean) =>
  (x: number, y: number): number =>
    AROUND.reduce((least, [dc, dr]) => {
      const cell = near(col + dc, row + dr)
      if (cell === undefined || !test(cell)) return least
      const [x0, y0] = [-dc * UNITS, -dr * UNITS]
      return Math.min(least, Math.hypot(Math.max(x0 - x, 0, x - x0 - UNITS), Math.max(y0 - y, 0, y - y0 - UNITS)))
    }, Infinity)

const isForest = ({ code }: Pick<Cell, 'code'>) => code === 'LFO'
const isBuilt = ({ code }: Pick<Cell, 'code'>) => code !== undefined && code !== 'LFO' && code !== 'LMO'
const isRocky = ({ land, code }: Pick<Cell, 'land' | 'code'>) =>
  code === undefined && (land === 'H' || land === 'M' || land === '.')

const pick = (names: string[], k: number): string => names[Math.min(names.length - 1, Math.floor(k * names.length))]
const OAKS = ['oak-0', 'oak-1', 'oak-2', 'oak-3']
const BIRCHES = ['birch-0', 'birch-1']
const FRUIT = ['fruit-0', 'fruit-1']
const PINES = ['pine-0', 'pine-1', 'pine-2']
const BUSHES = ['bush-0', 'bush-1', 'bush-2']
const ROCKS = ['rock-0', 'rock-1', 'rock-2']
const FLOWERS = ['flower-0', 'flower-1', 'flower-2']

// where plants can stand: not on the lane of the plains, not on the sand of the coast
const ROOM: Record<string, (x: number, y: number) => boolean> = {
  plains: (x, y) => x > 0.5 && x < 9.5 && y > 0.5 && y < 6.8,
  wild: (x, y) => x > 0.5 && x < 9.5 && y > 0.5 && y < 9.5,
  hillside: (x, y) => x > 0.6 && x < 9.4 && y > 0.6 && y < 9.4,
  coast: (x, y) => x > 0.5 && x < 6.6 && y > 0.5 && y < 9.5,
}

export const sceneryOf = (
  cell: Pick<Cell, 'col' | 'row' | 'land' | 'code' | 'pi'>,
  near: Near
): Scenery | undefined => {
  const id = landOf(cell)
  if (id === undefined || cell.code !== undefined) return undefined
  const { col, row } = cell
  const shapes = LIFT[id].length
  const shape = Math.floor(hash(col, row, 7) * shapes)
  const [toForest, toBuilt, toRock] = map((test) => distanceTo(near, cell, test), [isForest, isBuilt, isRocky])
  const hilly = id === 'hillside'

  const propAt = (i: number, j: number): Prop | undefined => {
    // the point of the lattice of the whole town, so that the noise goes on across the cells
    const [gi, gj] = [i - col * GRID, j - row * GRID]
    const x = (i + 0.15 + 0.7 * hash(gi, gj, 1)) * STEP
    const y = (j + 0.15 + 0.7 * hash(gi, gj, 2)) * STEP
    if (!ROOM[id](x, y)) return undefined
    const [wx, wy] = [x - col * UNITS, y - row * UNITS]
    const chance = hash(gi, gj, 3)
    const kind = hash(gi, gj, 4)
    const size = 0.85 + 0.3 * hash(gi, gj, 5)
    const wood = noise(wx / 13, wy / 13, 11) * 0.7 + noise(wx / 4.5, wy / 4.5, 12) * 0.3
    const rocky = hilly ? 1 : 1 - fade(0, 5, toRock(x, y))
    const forest = 1 - fade(0, 6, toForest(x, y))
    const trees =
      clamp((wood - 0.5) * 3.4 + forest * 0.4 - (id === 'coast' ? fade(4, 6.4, x) : 0)) * (hilly ? 0.5 : 0.75)
    const thing = (name: string, scale = size, small = false): Prop => ({ name, x, y, scale, small })
    if (id === 'coast' && x > 5.3) return chance < 0.28 ? thing('reed-0', size, true) : undefined
    if (chance < trees) {
      if (kind < 0.12 + rocky * 0.6) return thing(pick(PINES, hash(gi, gj, 6)))
      if (toBuilt(x, y) < 4 && kind > 0.55) return thing(pick(FRUIT, hash(gi, gj, 6)))
      return thing(pick(noise(wx / 9, wy / 9, 13) > 0.62 ? BIRCHES : OAKS, hash(gi, gj, 6)))
    }
    const edge = 1 - Math.min(1, Math.abs(wood - 0.48) * 9)
    if (chance < trees + 0.025 + edge * 0.09) return thing(pick(BUSHES, kind))
    if (chance < trees + 0.025 + edge * 0.09 + 0.012 + rocky * 0.07) return thing(pick(ROCKS, kind))
    const meadow = noise(wx / 6, wy / 6, 14)
    if (meadow > 0.56 && chance > 0.72) return thing(pick(FLOWERS, noise(wx / 17, wy / 17, 15)), 1, true)
    return chance > 0.93 ? thing('tuft-0', size, true) : undefined
  }

  const props = chain((i: number) => map((j: number) => propAt(i, j), range(0, GRID)), range(0, GRID))
  return {
    // a coast of a player has its jetty. On the open coast only some cells have one.
    surface: id !== 'coast' ? `land-${id}-${shape}` : cell.pi !== undefined || hash(col, row, 8) < 0.22 ? 'coast' : '',
    // the far things first
    props: sortWith<Prop>([ascend(({ x, y }) => x + y)])(filter((prop): prop is Prop => prop !== undefined, props)),
  }
}

// the place of a thing in tile pixels, from the centre of the ground diamond of its cell
export const pointOf = (cell: Pick<Cell, 'land' | 'pi'>, shape: string, { x, y }: Prop): [number, number] => {
  const grid = LIFT[landOf(cell) ?? '']?.[Number(shape.split('-')[2] ?? 0)]
  return [((x - y) * TILE_WIDTH) / 2 / UNITS, ((x + y - UNITS) * TILE_HEIGHT) / 2 / UNITS - liftAt(grid, x, y)]
}
