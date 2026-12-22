import { join } from 'node:path'
import { chain, includes, map, prop } from 'ramda'
import catalog from './catalog.json' with { type: 'json' }
import { finalTiles, manifest, tally, wanted } from './manifest.js'
import { MANIFEST, TILES, listed, readJson, remove, write, writeJson } from './store.js'
import { placeholders } from './tiles.js'

// Makes the placeholder tiles of the app: node src/build.js
// The app's tile folder holds the final tiles and the placeholders together. `tileset.json` says which are which.
// This script does not change a final tile. It replaces all placeholders.

const base = readJson(join(TILES, MANIFEST))
const finals = map(prop('id'), finalTiles(base.tiles))
const made = placeholders(wanted(finalTiles(base.tiles), catalog))

listed(TILES)
  .filter(({ id }) => !includes(id, finals))
  .forEach(({ path }) => remove(join(TILES, path)))
chain(prop('files'), made).forEach(({ path, text }) => write(join(TILES, path), text))

const result = manifest(base, map(prop('tile'), made), catalog)
writeJson(join(TILES, MANIFEST), result)

console.log(`Tiles in ${TILES}:`, tally(result))
