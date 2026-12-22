import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chain, filter, map } from 'ramda'
import { parseName } from './manifest.js'
import { LODS } from './standard.js'

// The files of the app's tile folder. All reads and writes of the generator are here.

const here = dirname(fileURLToPath(import.meta.url))

/** The tile folder of the app. */
export const TILES = join(here, '..', '..', 'App', 'Resources', 'Tiles')
export const MANIFEST = 'tileset.json'

export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

export const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

export const writeJson = (path, data) => write(path, `${JSON.stringify(data, null, 1)}\n`)

/** The tile files below `root`: { id, layer, lod, path }. */
export const listed = (root) =>
  chain(
    ({ lod, dir }) =>
      existsSync(join(root, dir))
        ? filter(
            Boolean,
            map(
              (name) => {
                const parsed = parseName(name)
                return parsed && { ...parsed, lod, path: `${dir}/${name}` }
              },
              readdirSync(join(root, dir)).sort()
            )
          )
        : [],
    LODS
  )

export const remove = (path) => rmSync(path, { force: true })
