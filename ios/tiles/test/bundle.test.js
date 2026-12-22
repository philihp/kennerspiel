import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { chain, difference, has, map, prop, uniq, values } from 'ramda'
import catalog from '../src/catalog.json' with { type: 'json' }
import { codesOf } from '../src/manifest.js'
import { MANIFEST, TILES, listed, readJson } from '../src/store.js'

// Checks of the tile folder that the app has in its bundle. Run `node src/build.js` first.

const bundle = readJson(join(TILES, MANIFEST))
const ids = map(prop('id'), bundle.tiles)

describe('the tile folder of the app', () => {
  it('has a tile for each card of the game', () => {
    const missing = chain(codesOf, catalog).filter((code) => !has(code, bundle.codes))
    assert.deepEqual(missing, [])
  })

  it('has a tile for each code', () => {
    assert.deepEqual(difference(uniq(values(bundle.codes)), ids), [])
  })

  it('has an object layer of each tile in each level of detail', () => {
    const missing = chain(
      ({ dir }) =>
        bundle.tiles
          .filter(({ id, kind }) => kind !== 'overlay' && !existsSync(join(TILES, dir, `${id}-object.svg`)))
          .map(({ id }) => `${dir}/${id}`),
      bundle.standard.lods
    )
    assert.deepEqual(missing, [])
  })

  it('has no file without a tile', () => {
    assert.deepEqual(difference(uniq(map(prop('id'), listed(TILES))), ids), [])
  })
})
