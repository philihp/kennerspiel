import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { addIndex, chain, join as joinText, map, pipe, replace } from 'ramda'
import { isPlaceholder } from './manifest.js'
import { CANVAS, LODS } from './standard.js'
import { MANIFEST, TILES, readJson, write } from './store.js'

// Makes one SVG sheet with all tiles of the app, so that a person can look at them:
//   node src/preview.js [level 0-2] [output file]
// Each tile is on its terrain, with the lane. A placeholder has a grey label, a final tile has a black label.
// The sheet is not a tile: it uses text and nested drawings, which the tile standard does not permit.

const lod = Number(process.argv[2] ?? 1)
const out = resolve(process.argv[3] ?? join('preview', `sheet-lod${lod}.svg`))

const COLUMNS = 10
const CELL = { width: CANVAS.width + 16, height: 250 }
const SEAT_COLOURS = ['#b4432f', '#3f7d4e', '#3b6ea5', '#e8e2d0']

const body = pipe(replace(/^[\s\S]*?<svg[^>]*>/, ''), replace(/<\/svg>\s*$/, ''))

const layer = (id, name) => {
  const path = join(TILES, LODS[lod].dir, `${id}-${name}.svg`)
  return existsSync(path) ? body(readFileSync(path, 'utf8')) : ''
}

const cell = (tile, index) => {
  const x = (index % COLUMNS) * CELL.width + 8
  const y = Math.floor(index / COLUMNS) * CELL.height - 110
  const land = tile.kind === 'terrain' ? tile.id : (tile.on ?? 'plains')
  const parts =
    tile.kind === 'terrain'
      ? [layer(land, 'ground'), layer('lane', 'ground'), layer(land, 'object')]
      : [layer(land, 'ground'), layer('lane', 'ground'), layer(tile.id, 'ground'), layer(tile.id, 'object')]
  return [
    `<g transform="translate(${x},${y})" color="${SEAT_COLOURS[index % 4]}">`,
    ...parts,
    `<text x="128" y="${CANVAS.height - 26}" text-anchor="middle" font-family="Georgia, serif" font-size="13" fill="${isPlaceholder(tile) ? '#8a7a66' : '#2a1f18'}">${tile.id} ${tile.name}</text>`,
    '</g>',
  ]
}

const sheet = (tiles) => {
  const rows = Math.ceil(tiles.length / COLUMNS)
  const [width, height] = [COLUMNS * CELL.width, rows * CELL.height + 40]
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    `<rect width="${width}" height="${height}" fill="#efe6cf"/>`,
    ...chain(
      (pair) => cell(...pair),
      addIndex(map)((tile, index) => [tile, index], tiles)
    ),
    '</svg>',
  ]
}

const { tiles } = readJson(join(TILES, MANIFEST))
write(out, `${joinText('\n', sheet(tiles.filter(({ kind }) => kind !== 'overlay')))}\n`)
console.log(out)
