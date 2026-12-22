import {
  add,
  chain,
  curry,
  filter,
  length,
  map,
  multiply,
  pipe,
  prop,
  reduce,
  subtract,
  sum,
  times,
  zipWith,
} from 'ramda'
import { INK, SEAT, mix, shade } from './color.js'
import { polygon } from './shape.js'
import { project } from './standard.js'

// Convex solids in tile space [u, v, z]. A solid is a list of faces: { points, fill }.
// `solid` hides the faces that look away from the viewer, and gives each visible face its light.

/** The viewer is in front of the low columns and the low rows, and above the land. */
const VIEW = [-1, -1, 1]

const minus = zipWith(subtract)
const dot = pipe(zipWith(multiply), sum)
const scale = curry((k, vector) => map(multiply(k), vector))
const unit = (vector) => scale(1 / Math.hypot(...vector), vector)
const cross = ([a1, a2, a3], [b1, b2, b3]) => [a2 * b3 - a3 * b2, a3 * b1 - a1 * b3, a1 * b2 - a2 * b1]
const middle = (points) => scale(1 / length(points), reduce(zipWith(add), [0, 0, 0], points))

/** The sun is above the lower left of the screen: walls that face the low rows are bright. */
const SUN = unit([-0.3, -0.8, 1])

const outward = curry((centre, points) => {
  const [a, b, c] = points
  const raw = unit(cross(minus(b, a), minus(c, a)))
  return dot(raw, minus(middle(points), centre)) < 0 ? scale(-1, raw) : raw
})

const brightness = (normal) => 0.66 + 0.4 * Math.max(0, dot(normal, SUN))

/** The style of a filled part. Level 0 has no outlines. */
export const edged = curry((lod, fill) =>
  lod === 0
    ? { fill }
    : { fill, stroke: fill === SEAT ? INK : mix(fill, INK, 0.62), strokeWidth: 0.9, strokeLinejoin: 'round' }
)

/** A face in the seat colour cannot be shaded as a number, so a second polygon puts the light on it. */
const veil = (k) => ({ fill: k < 1 ? '#4a4266' : '#fffaea', opacity: Math.abs(1 - k) * 0.8 })

const paint = curry((lod, { points, fill, normal }) => {
  const k = brightness(normal)
  const flat = map(project, points)
  return fill === SEAT
    ? [polygon(edged(lod, SEAT), flat), polygon(veil(k), flat)]
    : [polygon(edged(lod, shade(k, fill)), flat)]
})

export const solid = curry((lod, faces) => {
  const centre = middle(chain(prop('points'), faces))
  return pipe(
    map((face) => ({ ...face, normal: outward(centre, face.points) })),
    filter(({ normal }) => dot(normal, VIEW) > 1e-6),
    chain(paint(lod))
  )(faces)
})

// ---- footprints: lists of [u, v] ----

export const rectangle = ({ u, v, w, d }) => [
  [u, v],
  [u + w, v],
  [u + w, v + d],
  [u, v + d],
]

export const ring = ({ u, v, r, sides = 8 }) =>
  times((i) => {
    const angle = ((i + 0.5) * 2 * Math.PI) / sides
    return [u + r * Math.cos(angle), v + r * Math.sin(angle)]
  }, sides)

const lift = curry((z, foot) => map(([u, v]) => [u, v, z], foot))

const footMiddle = (foot) => scale(1 / length(foot), reduce(zipWith(add), [0, 0], foot))

const taper = curry((k, foot) => {
  const [cu, cv] = footMiddle(foot)
  return map(([u, v]) => [cu + (u - cu) * k, cv + (v - cv) * k], foot)
})

const walls = (low, high, fill) =>
  low.map((point, i) => {
    const next = (i + 1) % low.length
    return { points: [point, low[next], high[next], high[i]], fill }
  })

// ---- solids: lists of faces ----

/** A footprint pulled up from z to z + h. `top` below 1 makes the upper end narrower. */
export const prism = curry(({ z = 0, h, top = 1, cap }, fill, foot) => {
  const low = lift(z, foot)
  const high = lift(z + h, taper(top, foot))
  return [{ points: high, fill: cap ?? fill }, ...walls(low, high, fill)]
})

/** A footprint that closes in one point above its middle. */
export const pyramid = curry(({ z = 0, h }, fill, foot) => {
  const low = lift(z, foot)
  const [cu, cv] = footMiddle(foot)
  const apex = [cu, cv, z + h]
  return low.map((point, i) => ({ points: [point, low[(i + 1) % low.length], apex], fill }))
})

/**
 * A roof with two slopes above the rectangle (u, v, w, d). `z` is the height of the eaves and `h` the height of the
 * ridge above them. The ridge goes along 'u' or along 'v'. `over` is the overhang.
 */
export const gable = curry(({ u, v, z, w, d, h, along = 'u', over = 0.03 }, fill, end) => {
  const [u0, v0, u1, v1] = [u - over, v - over, u + w + over, v + d + over]
  const [um, vm] = [(u0 + u1) / 2, (v0 + v1) / 2]
  const corner = { a: [u0, v0, z], b: [u1, v0, z], c: [u1, v1, z], e: [u0, v1, z] }
  const ridge =
    along === 'u'
      ? [
          [u0, vm, z + h],
          [u1, vm, z + h],
        ]
      : [
          [um, v0, z + h],
          [um, v1, z + h],
        ]
  const [r0, r1] = ridge
  return along === 'u'
    ? [
        { points: [corner.a, corner.b, r1, r0], fill },
        { points: [corner.e, corner.c, r1, r0], fill },
        { points: [corner.a, corner.e, r0], fill: end ?? fill },
        { points: [corner.b, corner.c, r1], fill: end ?? fill },
      ]
    : [
        { points: [corner.a, corner.e, r1, r0], fill },
        { points: [corner.b, corner.c, r1, r0], fill },
        { points: [corner.a, corner.b, r0], fill: end ?? fill },
        { points: [corner.e, corner.c, r1], fill: end ?? fill },
      ]
})

// ---- ready parts: lists of shapes ----

export const box = curry((lod, { u, v, z = 0, w, d, h, cap }, fill) =>
  solid(lod, prism({ z, h, cap }, fill, rectangle({ u, v, w, d })))
)

export const roof = curry((lod, spec, fill, end) => solid(lod, gable(spec, fill, end)))

export const spire = curry((lod, { u, v, z, w, d, h, over = 0.02 }, fill) =>
  solid(lod, pyramid({ z, h }, fill, rectangle({ u: u - over, v: v - over, w: w + 2 * over, d: d + 2 * over })))
)

export const column = curry((lod, { u, v, z = 0, r, h, top = 1, sides: count = 8, cap }, fill) =>
  solid(lod, prism({ z, h, top, cap }, fill, ring({ u, v, r, sides: count })))
)

export const cone = curry((lod, { u, v, z = 0, r, h, sides: count = 8 }, fill) =>
  solid(lod, pyramid({ z, h }, fill, ring({ u, v, r, sides: count })))
)

// ---- flat details on the walls that the viewer sees ----

/** A rectangle on the wall that faces the low rows (lower left of the screen). `across` is a part of the width. */
export const onFront = curry(({ u, v, z = 0, w }, [a0, a1], [z0, z1]) => [
  [u + w * a0, v, z + z0],
  [u + w * a1, v, z + z0],
  [u + w * a1, v, z + z1],
  [u + w * a0, v, z + z1],
])

/** A rectangle on the wall that faces the low columns (lower right of the screen). */
export const onSide = curry(({ u, v, z = 0, d }, [b0, b1], [z0, z1]) => [
  [u, v + d * b0, z + z0],
  [u, v + d * b1, z + z0],
  [u, v + d * b1, z + z1],
  [u, v + d * b0, z + z1],
])

/** A flat polygon in tile space, for example a door or a field. */
export const patch = curry((style, points) => polygon(style, map(project, points)))
