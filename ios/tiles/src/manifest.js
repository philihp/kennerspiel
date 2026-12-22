import {
  chain,
  complement,
  countBy,
  filter,
  fromPairs,
  has,
  head,
  includes,
  last,
  map,
  max,
  pipe,
  prop,
  propOr,
  reduce,
  reject,
  slice,
} from 'ramda'
import { ANCHOR, DOOR_ROW, LODS, TILE, toStandard } from './standard.js'

// The data of the manifest (tileset.json). The schema is the schema of the tile standard, with one more field:
// a tile that this generator made has `placeholder: true`. A tile without that field is final art.

const SEATS = ['R', 'G', 'B', 'W']

/** The engine codes of a catalog entry. The cards that each player has get one tile for all colours. */
export const codesOf = ({ id, kind }) =>
  kind === 'settlement' || kind === 'heartland'
    ? map((seat) => `${head(id)}${seat}${slice(1, Infinity, id)}`, SEATS)
    : [id]

const LAND = { P: 'plains', H: 'hillside', C: 'coast', M: 'mountain', W: 'water' }

/** The terrain that the preview puts below a card: plains if the card can be there. */
export const landOf = ({ terrain }) => LAND[includes('P', terrain) ? 'P' : last(terrain)]

export const isPlaceholder = propOr(false, 'placeholder')
export const finalTiles = reject(isPlaceholder)

/** The catalog entries that need a placeholder: no final tile, and no other tile that they use. */
export const wanted = (finals, catalog) => {
  const done = map(prop('id'), finals)
  return filter((entry) => !includes(entry.id, done) && !has('uses', entry), catalog)
}

/** `below-mountain-ground.svg` gives { id: 'below-mountain', layer: 'ground' }. */
export const parseName = (name) => {
  const found = /^(.+)-(ground|object)\.svg$/.exec(name)
  return found ? { id: found[1], layer: found[2] } : undefined
}

const round = (n) => Number(n.toFixed(3))

const top = pipe(
  chain(prop('extent')),
  reduce((accum, [, y]) => Math.min(accum, y), ANCHOR[1])
)

/** The manifest entry of a placeholder tile. `files` are the files of this tile: { lod, layer, count, extent }. */
export const entryOf = ({ entry, door, area, files }) => {
  const [u1, v1] = toStandard([area[0], area[1]])
  const [u0, v0] = toStandard([area[2], area[3]])
  const counts = map(({ lod }) => reduce((sum, file) => sum + (file.lod === lod ? file.count : 0), 0, files), LODS)
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind === 'heartland' ? 'building' : entry.kind,
    codes: codesOf(entry),
    on: landOf(entry),
    layers: ['ground', 'object'],
    footprint: map(round, [u0, v0, u1, v1]),
    height: round(max(0, (ANCHOR[1] - top(files)) / TILE.rise)),
    door: map(round, toStandard([door[0], DOOR_ROW])),
    elements: counts,
    placeholder: true,
  }
}

const codePairs = (tile) => map((code) => [code, tile.id], tile.codes ?? [])

/** The codes of the cards that use the tile of a different card. */
const borrowed = pipe(
  filter(has('uses')),
  chain((entry) => map((code) => [code, entry.uses], codesOf(entry))),
  fromPairs
)

/** The full manifest: the final tiles of `base`, then the placeholders. */
export const manifest = (base, placeholders, catalog) => {
  const finals = finalTiles(base.tiles)
  const tiles = [...finals, ...placeholders]
  const known = map(prop('id'), tiles)
  return {
    ...base,
    codes: {
      ...filter((id) => includes(id, map(prop('id'), finals)), base.codes),
      ...fromPairs(chain(codePairs, placeholders)),
      ...filter((id) => includes(id, known), borrowed(catalog)),
    },
    tiles,
  }
}

/** How many tiles are final and how many are placeholders. */
export const tally = pipe(
  prop('tiles'),
  countBy((tile) => (isPlaceholder(tile) ? 'placeholder' : 'final'))
)

export const notPlaceholder = complement(isPlaceholder)
