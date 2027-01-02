// Makes the sprite files of the town view from a folder of tiles (isometric tileset standard v1).
// Use: node scripts/townSprites.mjs <folder with tileset.json and svg/lod0, svg/lod1, svg/lod2> <folder with the meeple files>
//        <folder with the parts of the generated land>
// The parts of the generated land (surfaces with no plants, single plants and stones, scatter.json with the heights)
// come from the tile generator: THEME=grounds LOD=0|1|2 node scatter.mjs <folder>, one run for each level.
// The meeple files (lay-brother.svg, prior.svg: 32 x 36, feet at 16,30) go into the first sprite file.
// Each sprite file holds one <g id="t<lod>-<tile id>-<layer>"> for each tile layer. The town view puts a file into
// the page one time and draws each cell with <use>, so that `currentColor` in a tile takes the colour of the seat.
import { copyFileSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const [source, meeples, scatter] = process.argv.slice(2)
const here = (...parts) => new URL(join('..', ...parts), import.meta.url)

const inner = (svg) =>
  svg
    .replace(/<metadata[\s\S]*?<\/metadata>/g, '')
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/>\s+</g, '><')

const symbol = (folder, lod) => (file) =>
  `<g id="t${lod}-${file.replace(/\.svg$/, '')}">${inner(readFileSync(join(folder, 'svg', `lod${lod}`, file), 'utf8'))}</g>`
const symbols = (folder, lod) =>
  readdirSync(join(folder, 'svg', `lod${lod}`))
    .filter((file) => file.endsWith('.svg'))
    .sort()
    .map(symbol(folder, lod))
    .join('')

const meeple = (name) => `<g id="meeple-${name}">${inner(readFileSync(join(meeples, `${name}.svg`), 'utf8'))}</g>`
const people = (lod) => (lod === 0 ? ['lay-brother', 'prior'].map(meeple).join('') : '')

const sprite = (lod) =>
  `<svg xmlns="http://www.w3.org/2000/svg"><defs>${symbols(source, lod)}${symbols(scatter, lod)}${people(lod)}</defs></svg>`

const manifest = JSON.parse(readFileSync(join(source, 'tileset.json'), 'utf8'))
const tile = ({ id, name, kind, on, height, door, cloister }) => [id, { name, kind, on, height, door, cloister }]

;[0, 1, 2].forEach((lod) => writeFileSync(here('public', 'town', `lod${lod}.svg`), sprite(lod)))
writeFileSync(
  here('src', 'components', 'town', 'tileset.json'),
  `${JSON.stringify({ codes: manifest.codes, tiles: Object.fromEntries(manifest.tiles.map(tile)) }, null, 1)}\n`
)
copyFileSync(join(scatter, 'scatter.json'), here('src', 'components', 'town', 'scatter.json'))
