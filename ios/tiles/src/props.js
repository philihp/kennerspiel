import { curry, map, times } from 'ramda'
import { INK, PALETTE, SEAT, mix, shade } from './color.js'
import { roll } from './random.js'
import { ellipse, polygon, polyline } from './shape.js'
import { edged } from './solid.js'
import { project } from './standard.js'

// Small parts that the models use: trees, flags, and things on the ground.

/** Runs `parts` only from the level `min` up. A lower level gets nothing. */
export const from = curry((min, lod, parts) => (lod >= min ? parts() : []))

/** A flat spot on the ground. An ellipse that is two times as wide as it is high lies flat on the land. */
export const spot = curry((style, radius, at) => ellipse(style, project(at), [radius, radius / 2]))

const shadow = spot({ fill: '#2c3a2a', opacity: 0.16 })

const trunk = curry((lod, size, [x, y]) =>
  polygon(edged(lod, PALETTE.trunk), [
    [x - 3 * size, y],
    [x - 2 * size, y - 30 * size],
    [x + 2 * size, y - 30 * size],
    [x + 3 * size, y],
  ])
)

const round = curry((style, [cx, cy, r]) => ellipse(style, [cx, cy], [r, r]))

/** A tree with leaves. The leaves are circles; a higher level has more circles. */
export const leafTree = curry((lod, size, seed, at) => {
  const [x, y] = project(at)
  const blobs = times((i) => {
    const angle = (i / 5) * 2 * Math.PI + roll(seed, i)
    return [
      x + Math.cos(angle) * 13 * size,
      y - 44 * size + Math.sin(angle) * 9 * size,
      (13 + 5 * roll(seed, i + 9)) * size,
    ]
  }, 5)
  return [
    shadow(16 * size, at),
    ...from(1, lod, () => [trunk(lod, size, [x, y])]),
    ...from(1, lod, () => map(round(edged(lod, PALETTE.leafDark)), blobs)),
    round(edged(lod, PALETTE.leaf), [x, y - 48 * size, 18 * size]),
    ...from(2, lod, () =>
      map(
        ([cx, cy, r]) =>
          round({ fill: mix(PALETTE.leaf, '#ffffff', 0.4), opacity: 0.8 }, [cx - r * 0.2, cy - r * 0.35, r * 0.5]),
        blobs.slice(0, 3)
      )
    ),
  ]
})

export const pineTree = curry((lod, size, at) => {
  const [x, y] = project(at)
  const tier = (i) =>
    polygon(edged(lod, shade(0.9 + i * 0.06, PALETTE.pine)), [
      [x - (17 - i * 4) * size, y - (8 + i * 15) * size],
      [x, y - (38 + i * 15) * size],
      [x + (17 - i * 4) * size, y - (8 + i * 15) * size],
    ])
  return [shadow(12 * size, at), ...from(1, lod, () => [trunk(lod, size * 0.7, [x, y])]), ...times(tier, 3)]
})

/** A pole with a small flag in the seat colour of the owner. */
export const flag = curry((lod, [u, v], height) => {
  const [x, y] = project([u, v, height])
  const [bx, by] = project([u, v, 0])
  return [
    polygon({ fill: INK }, [
      [bx - 1, by],
      [bx + 1, by],
      [x + 1, y],
      [x - 1, y],
    ]),
    polygon(edged(lod, SEAT), [
      [x, y],
      [x + 24, y + 7],
      [x, y + 15],
    ]),
  ]
})

export const cross = (at) => {
  const [x, y] = project(at)
  const line = polyline({ stroke: INK, strokeWidth: 2, strokeLinecap: 'round' })
  return [
    line([
      [x, y],
      [x, y - 16],
    ]),
    line([
      [x - 5, y - 11],
      [x + 5, y - 11],
    ]),
  ]
}
