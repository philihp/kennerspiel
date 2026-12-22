import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { includes, map, prop } from 'ramda'
import { finalTiles, manifest } from './manifest.js'
import { MANIFEST, TILES, listed, readJson, remove, writeJson } from './store.js'

// Puts a release of the final tileset into the app: node src/adopt.js <folder of the release>
// The release has `tileset.json` and `svg/lod0`, `svg/lod1`, `svg/lod2`. The files are copied without a change.
// Then run `node src/build.js`, which makes placeholders for the cards that the release does not have.

const release = resolve(process.argv[2] ?? '')

if (!existsSync(join(release, MANIFEST))) {
  console.error(`There is no ${MANIFEST} in ${release}. Give the folder of an extracted tileset release.`)
  process.exit(1)
}

const base = readJson(join(release, MANIFEST))
const ids = map(prop('id'), finalTiles(base.tiles))
const files = listed(release).filter(({ id }) => includes(id, ids))

listed(TILES).forEach(({ path }) => remove(join(TILES, path)))
files.forEach(({ path }) => {
  mkdirSync(dirname(join(TILES, path)), { recursive: true })
  copyFileSync(join(release, path), join(TILES, path))
})
writeJson(join(TILES, MANIFEST), manifest(base, [], []))

console.log(`Adopted ${ids.length} final tiles (${files.length} files) from ${release}.`)
