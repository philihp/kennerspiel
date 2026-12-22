import { chain, curry, map, sortBy, times } from 'ramda'
import { PALETTE, SEAT, mix, shade } from './color.js'
import { cross, flag, from, leafTree, pineTree } from './props.js'
import { between, pick, roll, rolls } from './random.js'
import { ellipse, polyline } from './shape.js'
import {
  box,
  column,
  cone,
  edged,
  onFront,
  onSide,
  patch,
  prism,
  pyramid,
  rectangle,
  ring,
  roof,
  solid,
  spire,
} from './solid.js'
import { DOOR_ROW, project } from './standard.js'

// Placeholder models of the cards. A model is a simple shape that says what kind of card it is.
// The final art replaces a placeholder tile by tile. Each model gives its shapes in draw order,
// and the place of its door, so that the ground layer can draw a path to it.

/** The lowest row that tall art uses. The walk strip in front of it stays free. */
const FRONT = -0.2

const GLASS = PALETTE.glass
const DARK = PALETTE.door

const looks = (entry, seed) =>
  entry.cloister
    ? { wall: PALETTE.stone, roof: PALETTE.slate }
    : { wall: PALETTE.plaster, roof: pick([PALETTE.tile, PALETTE.thatch, PALETTE.tile], roll(seed, 30)) }

const door = curry((lod, spec, across) =>
  patch(
    edged(lod, DARK),
    onFront(spec, [across - 0.04 / spec.w, across + 0.04 / spec.w], [0, Math.min(0.13, spec.h * 0.6)])
  )
)

const frontWindow = curry((lod, spec, across) =>
  patch(
    edged(lod, GLASS),
    onFront(spec, [across - 0.03 / spec.w, across + 0.03 / spec.w], [spec.h * 0.42, spec.h * 0.74])
  )
)

const sideWindow = curry((lod, spec, across) =>
  patch(
    edged(lod, GLASS),
    onSide(spec, [across - 0.03 / spec.d, across + 0.03 / spec.d], [spec.h * 0.42, spec.h * 0.74])
  )
)

/** Lines on the slope of a roof that the viewer sees. */
const courses = ({ u, v, z = 0, w, d, h: walls, rise, along = 'u' }, fill) => {
  const over = 0.03
  const h = z + walls
  const line = (t) =>
    along === 'u'
      ? [
          [u - over, v - over + (d / 2 + over) * t, h + rise * t],
          [u + w + over, v - over + (d / 2 + over) * t, h + rise * t],
        ]
      : [
          [u - over + (w / 2 + over) * t, v - over, h + rise * t],
          [u - over + (w / 2 + over) * t, v + d + over, h + rise * t],
        ]
  return map(
    (t) =>
      polyline(
        { stroke: shade(0.55, fill === SEAT ? '#999999' : fill), strokeWidth: 0.7, opacity: 0.7 },
        map(project, line(t))
      ),
    [0.3, 0.6]
  )
}

/**
 * A house: four walls and a roof with two slopes. The door is in the wall that faces the low rows.
 * spec: u, v (the corner with the lowest column and row), w, d, h (walls), rise (roof), along (ridge).
 */
const hall = curry((lod, look, spec) => {
  const { z = 0, h, rise, along = 'u', doorAt = 0.5, windows = true, hasDoor = true } = spec
  return [
    ...box(lod, spec, look.wall),
    ...from(1, lod, () => [
      ...(hasDoor ? [door(lod, spec, doorAt)] : []),
      ...(windows && spec.w > 0.3 ? map(frontWindow(lod, spec), doorAt < 0.4 ? [0.62, 0.84] : [0.18, 0.82]) : []),
      ...(windows && spec.d > 0.22 ? [sideWindow(lod, spec, 0.5)] : []),
    ]),
    ...roof(lod, { ...spec, z: z + h, h: rise, along }, look.roof, look.wall),
    ...from(2, lod, () => courses(spec, look.roof)),
  ]
})

const doorOf = (spec) => [spec.u + spec.w * (spec.doorAt ?? 0.5), spec.v]

const chimney = curry((lod, { u, v, z }) => box(lod, { u, v, z, w: 0.05, d: 0.05, h: 0.12 }, PALETTE.stone))

const byDepth = sortBy(({ u, v, w = 0, d = 0 }) => -(u + w / 2 + v + d / 2))

// ---- the models ----

const house = (lod, seed, look) => {
  const r = rolls(seed, 8)
  const along = r[4] < 0.65 ? 'u' : 'v'
  const w = along === 'u' ? between(0.5, 0.7, r[0]) : between(0.36, 0.46, r[0])
  const d = along === 'u' ? between(0.34, 0.44, r[1]) : between(0.44, 0.56, r[1])
  const spec = {
    u: -w / 2 + between(0.0, 0.08, r[5]),
    v: FRONT + 0.02,
    w,
    d,
    h: between(0.2, 0.3, r[2]),
    rise: between(0.14, 0.22, r[3]),
    along,
  }
  const shed = {
    u: spec.u - 0.16,
    v: spec.v + 0.06,
    w: 0.16,
    d: Math.max(0.16, d - 0.14),
    h: spec.h * 0.62,
    rise: spec.rise * 0.5,
    along: 'v',
    hasDoor: false,
    windows: false,
  }
  return {
    shapes: [
      ...hall(lod, look, spec),
      ...(r[6] > 0.45
        ? from(1, lod, () => chimney(lod, { u: spec.u + w * 0.7, v: spec.v + d * 0.55, z: spec.h + spec.rise * 0.5 }))
        : []),
      ...(r[7] > 0.5 && spec.u - 0.16 > -0.47 ? hall(lod, look, shed) : []),
    ],
    door: doorOf(spec),
  }
}

const church = (lod, seed, look) => {
  const r = rolls(seed, 4)
  const nave = { u: -0.34, v: FRONT + 0.04, w: 0.5, d: 0.3, h: 0.28, rise: 0.2, along: 'u', doorAt: 0.3 }
  const tower = { u: 0.16, v: FRONT + 0.06, w: 0.24, d: 0.24, h: between(0.5, 0.66, r[0]) }
  return {
    shapes: [
      ...box(lod, tower, look.wall),
      ...from(1, lod, () => [patch(edged(lod, GLASS), onFront(tower, [0.36, 0.64], [tower.h * 0.66, tower.h * 0.86]))]),
      ...spire(lod, { ...tower, z: tower.h, h: between(0.24, 0.34, r[1]) }, look.roof),
      ...from(1, lod, () => cross([tower.u + 0.12, tower.v + 0.12, tower.h + between(0.24, 0.34, r[1])])),
      ...hall(lod, look, nave),
    ],
    door: doorOf(nave),
  }
}

const tower = (lod, seed, look) => {
  const r = rolls(seed, 3)
  const body = { u: 0, v: 0.08, r: 0.15, h: between(0.7, 0.9, r[0]), top: 0.8 }
  const face = body.v - body.r * Math.cos(Math.PI / 8)
  return {
    shapes: [
      ...column(lod, body, look.wall),
      ...from(1, lod, () => [
        patch(edged(lod, DARK), [
          [-0.035, face, 0],
          [0.035, face, 0],
          [0.035, face, 0.13],
          [-0.035, face, 0.13],
        ]),
        patch(edged(lod, GLASS), [
          [-0.022, face + 0.012, body.h * 0.6],
          [0.022, face + 0.012, body.h * 0.6],
          [0.022, face + 0.012, body.h * 0.72],
          [-0.022, face + 0.012, body.h * 0.72],
        ]),
      ]),
      ...cone(lod, { u: body.u, v: body.v, z: body.h, r: body.r * 0.8 + 0.03, h: 0.22 }, look.roof),
    ],
    door: [0, face],
  }
}

const turret = curry((lod, look, { u, v, h }) => [
  ...column(lod, { u, v, r: 0.085, h }, look.wall),
  ...cone(lod, { u, v, z: h, r: 0.1, h: 0.16 }, look.roof),
])

const keep = (lod, seed, look) => {
  const block = { u: -0.26, v: FRONT + 0.08, w: 0.52, d: 0.44, h: 0.4, cap: shade(1.1, look.wall), doorAt: 0.5 }
  const [u0, v0, u1, v1] = [block.u, block.v, block.u + block.w, block.v + block.d]
  const gate = patch(edged(lod, DARK), onFront(block, [0.4, 0.6], [0, 0.2]))
  return {
    shapes: [
      ...turret(lod, look, { u: u1, v: v1, h: 0.62 }),
      ...box(lod, block, look.wall),
      ...from(1, lod, () => [
        gate,
        ...map(frontWindow(lod, block), [0.2, 0.8]),
        ...map(sideWindow(lod, block), [0.3, 0.7]),
      ]),
      ...box(lod, { u: -0.1, v: FRONT + 0.2, z: 0.4, w: 0.22, d: 0.22, h: 0.2 }, look.wall),
      ...spire(lod, { u: -0.1, v: FRONT + 0.2, z: 0.6, w: 0.22, d: 0.22, h: 0.2 }, look.roof),
      ...turret(lod, look, { u: u1, v: v0, h: 0.56 }),
      ...turret(lod, look, { u: u0, v: v1, h: 0.56 }),
      ...turret(lod, look, { u: u0, v: v0, h: 0.56 }),
    ],
    door: doorOf(block),
  }
}

const manor = (lod, seed, look) => {
  const main = { u: -0.36, v: FRONT + 0.1, w: 0.72, d: 0.38, h: 0.3, rise: 0.2, along: 'u', hasDoor: false }
  const porch = { u: -0.11, v: FRONT + 0.0, w: 0.22, d: 0.14, h: 0.3, rise: 0.14, along: 'v', windows: false }
  return {
    shapes: [
      ...hall(lod, look, main),
      ...from(1, lod, () => chain((u) => chimney(lod, { u, v: main.v + 0.2, z: 0.4 }), [-0.26, 0.2])),
      ...hall(lod, look, porch),
    ],
    door: doorOf(porch),
  }
}

const vines = (lod) => {
  const row = (i) => {
    const v = FRONT + 0.52 - i * 0.12
    return [
      ...box(lod, { u: -0.38, v, w: 0.76, d: 0.045, h: 0.1 }, PALETTE.leafDark),
      ...from(2, lod, () =>
        map((u) => ellipse({ fill: '#8f7aa6' }, project([u, v, 0.05]), [3, 3]), [-0.3, -0.15, 0.0, 0.15, 0.3])
      ),
    ]
  }
  return {
    shapes: [
      patch({ fill: PALETTE.soil, opacity: 0.7 }, rectangle({ u: -0.42, v: FRONT, w: 0.84, d: 0.62 })),
      ...chain(
        row,
        times((i) => i, 5)
      ),
    ],
    door: [0, FRONT],
  }
}

const stones = (lod, seed, look, entry) => {
  const places = map(([u, v]) => ({ u, v, w: 0.06, d: 0.05 }), ring({ u: 0, v: FRONT + 0.34, r: 0.26, sides: 7 }))
  const stone = (spec, i) => box(lod, { ...spec, h: 0.16 + 0.1 * roll(seed, i) }, PALETTE.rock)
  return {
    shapes: [
      ...byDepth(places).slice(0, 4).flatMap(stone),
      ...box(lod, { u: -0.07, v: FRONT + 0.3, w: 0.14, d: 0.1, h: 0.07 }, shade(1.15, PALETTE.stone)),
      ...(entry.id === 'F36' ? cross([0, FRONT + 0.35, 0.07]) : []),
      ...byDepth(places).slice(4).flatMap(stone),
    ],
    door: [0, FRONT + 0.06],
  }
}

const tents = (lod) => {
  const tent = ({ u, v, r, h, fill }) => [
    ...solid(lod, pyramid({ h }, fill, ring({ u, v, r, sides: 6 }))),
    ...from(1, lod, () => flag(lod, [u, v], h + 0.1).slice(0, 1)),
  ]
  return {
    shapes: chain(
      tent,
      byDepth([
        { u: 0.16, v: FRONT + 0.4, r: 0.17, h: 0.28, fill: PALETTE.cloth },
        { u: -0.2, v: FRONT + 0.3, r: 0.15, h: 0.24, fill: PALETTE.tile },
        { u: 0.14, v: FRONT + 0.12, r: 0.12, h: 0.2, fill: PALETTE.slate },
      ])
    ),
    door: [-0.05, FRONT + 0.05],
  }
}

const hull = curry((lod, { u, v, z = 0 }) =>
  solid(
    lod,
    prism({ z, h: 0.08, top: 1.12 }, PALETTE.timber, [
      [u - 0.3, v],
      [u - 0.2, v - 0.09],
      [u + 0.2, v - 0.09],
      [u + 0.3, v],
      [u + 0.2, v + 0.09],
      [u - 0.2, v + 0.09],
    ])
  )
)

const pier = (lod, seed, look) => {
  const shed = { u: 0.02, v: FRONT + 0.2, w: 0.4, d: 0.3, h: 0.2, rise: 0.14, along: 'u', windows: false }
  const post = ([u, v]) => box(lod, { u, v, w: 0.03, d: 0.03, h: 0.12 }, PALETTE.timber)
  return {
    shapes: [
      ...box(lod, { u: -0.46, v: FRONT + 0.02, w: 0.92, d: 0.62, h: 0.03 }, mix(PALETTE.timber, PALETTE.cloth, 0.45)),
      ...hall(lod, { ...look, wall: mix(PALETTE.timber, PALETTE.plaster, 0.5) }, { ...shed, z: 0.03 }),
      ...(roll(seed, 2) > 0.4
        ? hull(lod, { u: -0.14, v: FRONT + 0.1, z: 0.03 })
        : chain(post, [
            [-0.3, FRONT + 0.3],
            [-0.2, FRONT + 0.16],
          ])),
      ...chain(post, [
        [-0.44, FRONT + 0.04],
        [0.4, FRONT + 0.04],
      ]),
    ],
    door: doorOf(shed),
  }
}

const wall = (lod, seed, look) => {
  const run = { u: -0.46, v: FRONT + 0.26, w: 0.92, d: 0.14, h: 0.28 }
  const merlon = (i) =>
    box(lod, { u: run.u + 0.02 + i * 0.13, v: run.v, z: run.h, w: 0.07, d: 0.05, h: 0.05 }, look.wall)
  const gate = { u: -0.13, v: FRONT + 0.2, w: 0.26, d: 0.26, h: 0.44, cap: shade(1.1, look.wall) }
  return {
    shapes: [
      ...box(lod, run, look.wall),
      ...from(1, lod, () =>
        chain(
          merlon,
          times((i) => i, 7)
        )
      ),
      ...box(lod, gate, look.wall),
      ...from(1, lod, () => [patch(edged(lod, DARK), onFront(gate, [0.3, 0.7], [0, 0.2]))]),
    ],
    door: [0, FRONT + 0.2],
  }
}

const hut = (lod, seed, look, entry) => {
  const body = { u: 0.04, v: FRONT + 0.26, r: 0.17, h: 0.15 }
  const face = body.v - body.r * Math.cos(Math.PI / 8)
  const trees =
    entry.id === 'I10'
      ? []
      : [...pineTree(lod, 0.9, [0.34, FRONT + 0.52]), ...leafTree(lod, 0.8, seed, [0.3, FRONT + 0.1])]
  return {
    shapes: [
      ...trees.slice(0, trees.length / 2),
      ...column(lod, body, mix(PALETTE.plaster, PALETTE.thatch, 0.3)),
      ...from(1, lod, () => [
        patch(edged(lod, DARK), [
          [body.u - 0.035, face, 0],
          [body.u + 0.035, face, 0],
          [body.u + 0.035, face, 0.11],
          [body.u - 0.035, face, 0.11],
        ]),
      ]),
      ...cone(lod, { u: body.u, v: body.v, z: body.h, r: 0.23, h: 0.26 }, PALETTE.thatch),
      ...trees.slice(trees.length / 2),
    ],
    door: [body.u, face],
  }
}

const SLOTS = [
  { u: 0.2, v: FRONT + 0.44 },
  { u: -0.26, v: FRONT + 0.42 },
  { u: 0.24, v: FRONT + 0.14 },
  { u: -0.04, v: FRONT + 0.26 },
  { u: -0.34, v: FRONT + 0.12 },
]

const village = (lod, seed, look, entry) => {
  const home = ({ u, v }, i) =>
    hall(
      lod,
      { wall: PALETTE.plaster, roof: SEAT },
      {
        u,
        v,
        w: 0.2,
        d: 0.16,
        h: 0.11 + 0.04 * roll(seed, i),
        rise: 0.1,
        along: roll(seed, i + 10) < 0.5 ? 'u' : 'v',
        windows: false,
      }
    )
  return { shapes: byDepth(SLOTS.slice(0, entry.houses ?? 3)).flatMap(home), door: [0, FRONT + 0.04] }
}

const MODELS = { house, church, tower, keep, manor, vines, stones, tents, pier, wall, hut, village }

const FLAG_AT = [-0.4, FRONT + 0.04]

/** A path on the ground, from the door to the walk strip. */
const path = curry((lod, [u, v]) => {
  const edge = [
    [u - 0.035, v],
    [u - 0.05, DOOR_ROW - 0.02],
    [u + 0.05, DOOR_ROW - 0.02],
    [u + 0.035, v],
  ]
  return [
    patch({ fill: PALETTE.path, opacity: 0.85 }, edge),
    ...from(1, lod, () => [
      polyline({ stroke: PALETTE.pathEdge, strokeWidth: 0.7, opacity: 0.6 }, map(project, [edge[0], edge[1]])),
      polyline({ stroke: PALETTE.pathEdge, strokeWidth: 0.7, opacity: 0.6 }, map(project, [edge[3], edge[2]])),
    ]),
  ]
})

/** The area that all placeholder models stay in: [u0, v0, u1, v1] in the axes of the models. */
export const AREA = [-0.47, FRONT, 0.47, 0.47]

/**
 * The placeholder of one card of the catalog: the shapes of its two layers, and the column offset of its door.
 * The settlements have a flag in the seat colour of the owner.
 */
export const structure = curry((lod, seed, entry) => {
  const model = MODELS[entry.shape](lod, seed, looks(entry, seed), entry)
  return {
    door: model.door,
    ground: path(lod, model.door),
    object: [...model.shapes, ...(entry.kind === 'settlement' ? flag(lod, FLAG_AT, 0.34) : [])],
  }
})
