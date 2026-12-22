// The tile standard of the isometric town, version 1. The full text is in the README of the tileset
// (/mnt/project-files/tileset/README.md, from the thread "Design standard isometric tileset").
// All sizes are design units: 1 unit is 1 point on the screen at zoom 1.

export const TILE = { width: 256, height: 128, rise: 160 }
export const CANVAS = { width: 256, height: 384 }
/** The centre of the ground diamond in the canvas. */
export const ANCHOR = [128, 320]

/** A level of detail applies while a tile is narrower than `below` points on the screen. */
export const LODS = [
  { lod: 0, dir: 'svg/lod0', below: 64, elements: 64 },
  { lod: 1, dir: 'svg/lod1', below: 160, elements: 256 },
  { lod: 2, dir: 'svg/lod2', below: Infinity, elements: 1024 },
]

/**
 * The placeholder models use the axes of the board, with the centre of the cell at (0, 0):
 * u is the column offset and v is the row offset, from -0.5 to 0.5. z goes up, in tile sides.
 * More columns are to the upper left of the screen, more rows are to the upper right.
 */
export const project = ([u, v, z = 0]) => [
  ANCHOR[0] + ((v - u) * TILE.width) / 2,
  ANCHOR[1] - ((u + v) * TILE.height) / 2 - z * TILE.rise,
]

/**
 * The manifest uses the u and v of the standard: 0 at the far corner of the diamond, 1 at the near edges.
 * In a cell, standard u = 0.5 - column offset and standard v = 0.5 - row offset.
 */
export const toStandard = ([u, v]) => [0.5 - u, 0.5 - v]

/** The walk strip is the part of the tile where the standard v is more than 0.75. No tall art is there. */
export const WALK_STRIP = -0.25

/** Where a person stands to use a building: on the edge of the walk strip (standard v = 0.76). */
export const DOOR_ROW = -0.26
