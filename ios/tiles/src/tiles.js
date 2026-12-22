import { chain, length, map } from 'ramda'
import { hash } from './random.js'
import { document, extents } from './shape.js'
import { LODS } from './standard.js'
import { AREA, structure } from './structures.js'
import { entryOf } from './manifest.js'

// The placeholder tiles of a list of catalog entries, as data. Nothing here reads or writes a file.

const layerFiles = (entry) =>
  chain(({ lod, dir }) => {
    const { door, ground, object } = structure(lod, hash(entry.id), entry)
    return map(
      ([layer, shapes]) => ({
        id: entry.id,
        layer,
        lod,
        door,
        path: `${dir}/${entry.id}-${layer}.svg`,
        shapes,
        count: length(shapes),
        extent: extents(shapes),
        text: document(shapes),
      }),
      [
        ['ground', ground],
        ['object', object],
      ]
    )
  }, LODS)

/** One placeholder: its manifest entry and its files ({ path, text, shapes, ... }). */
export const placeholder = (entry) => {
  const files = layerFiles(entry)
  return { tile: entryOf({ entry, door: files[0].door, area: AREA, files }), files }
}

export const placeholders = map(placeholder)
