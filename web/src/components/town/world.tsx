'use client'

import { memo, RefObject, useEffect, useMemo, useRef } from 'react'
import { chain, filter, map, range, reduce } from 'ramda'
import { Cell, centreOf, neighboursOf, TILE_HEIGHT, TILE_WIDTH, Town, wallsOf } from './layout'
import { infoOf, isPrior, seatOfClergy, tileOfLand } from './info'
import { pointOf, Prop, Scenery, sceneryOf } from './scenery'
import classes from './town.module.css'

// The drawing of the town: the ground of all cells, then the objects of all cells, in the draw order of the layout.

// the anchor of a tile picture: the centre of its ground diamond
const ANCHOR = [128, 320]
const LAY_BROTHER = 'meeple-lay-brother'
const PRIOR = 'meeple-prior'

export type Box = { x: number; y: number; w: number; h: number }

export const boundsOf = (cells: Pick<Cell, 'col' | 'row'>[]): Box => {
  const [x0, y0, x1, y1] = reduce(
    ([left, top, right, bottom], [x, y]) => [
      Math.min(left, x),
      Math.min(top, y),
      Math.max(right, x),
      Math.max(bottom, y),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
    map(centreOf, cells)
  )
  return { x: x0 - TILE_WIDTH / 2, y: y0 - TILE_HEIGHT / 2, w: x1 - x0 + TILE_WIDTH, h: y1 - y0 + TILE_HEIGHT }
}

// the ground diamond of a cell as the points of a polygon
export const diamondOf = (cell: Pick<Cell, 'col' | 'row'>): string => {
  const [x, y] = centreOf(cell)
  return `${x},${y - TILE_HEIGHT / 2} ${x + TILE_WIDTH / 2},${y} ${x},${y + TILE_HEIGHT / 2} ${x - TILE_WIDTH / 2},${y}`
}

type Sprites = { lod: number; ids: Set<string> }

const Tile = ({ lod, ids, id, layer, cell }: Sprites & { id?: string; layer: string; cell: Cell }) => {
  const name = `t${lod}-${id}-${layer}`
  if (id === undefined || !ids.has(name)) return null
  const [x, y] = centreOf(cell)
  return <use href={`#${name}`} x={x - ANCHOR[0]} y={y - ANCHOR[1]} />
}

const isWild = ({ pi }: Cell): boolean => pi === undefined
const keyOf = ({ col, row }: Cell): string => `${col},${row}`

const isCloisterAt = (town: Town) => (col: number, row: number) => infoOf(town.at(col, row)?.code ?? '').cloister

// The ground in 3 steps: the land of all cells, then all lanes, then the ground of the buildings. A lane is lower than
// the land, so the land of the next cell must not cover its end. A cloister cell has its own paved lane.
export const Ground = memo(({ town, lod, ids }: Sprites & { town: Town }) => (
  <g>
    {map(
      (cell) => (
        <g key={keyOf(cell)} className={isWild(cell) ? classes.ink : undefined}>
          <Tile lod={lod} ids={ids} id={tileOfLand(cell.land)} layer="ground" cell={cell} />
        </g>
      ),
      town.cells
    )}
    {map(
      (cell: Cell) => (
        <g key={keyOf(cell)} className={isWild(cell) ? classes.ink : undefined}>
          <Tile lod={lod} ids={ids} id="lane" layer="ground" cell={cell} />
        </g>
      ),
      filter((cell: Cell) => cell.land === 'P' && !isWild(cell) && !isCloisterAt(town)(cell.col, cell.row), town.cells)
    )}
    {map(
      (cell: Cell) => (
        <Tile key={keyOf(cell)} lod={lod} ids={ids} id={infoOf(cell.code ?? '').tile} layer="ground" cell={cell} />
      ),
      filter(({ code }: Cell) => code !== undefined, town.cells)
    )}
  </g>
))
Ground.displayName = 'Ground'

// A water cell with no building shows a boat when a settlement is next to it: the water gives that settlement 3
// dwelling points.
const hasBoat = (town: Town, cell: Cell): boolean =>
  cell.land === 'W' &&
  cell.code === undefined &&
  neighboursOf(town, cell).some(({ code }) => code !== undefined && infoOf(code).settlement)

// an occupied clergyman does not move: the person sits in the middle of the building
const Seated = ({ cell, clergy }: { cell: Cell; clergy: string }) => {
  const [x, y] = centreOf(cell)
  const prior = isPrior(clergy)
  return (
    <g
      transform={`translate(${x} ${y + 6}) scale(${prior ? 2.3 : 2} ${prior ? 1.9 : 1.65})`}
      style={{ color: seatOfClergy(clergy)?.fill }}
    >
      <use href={`#${prior ? PRIOR : LAY_BROTHER}`} x={-16} y={-30} />
    </g>
  )
}

// a code that has no tile picture yet: a plain sign with the name
const Sign = ({ cell, name }: { cell: Cell; name: string }) => {
  const [x, y] = centreOf(cell)
  return (
    <g>
      <path
        d={`M${x - 70} ${y - 6} l70 -35 l70 35 v-40 l-70 -35 l-70 35 z`}
        fill="currentColor"
        stroke="#3a2f28"
        strokeWidth={3}
      />
      <text x={x} y={y + 24} textAnchor="middle" fontSize={22} fontFamily="Times New Roman, serif" fill="#3a2f28">
        {name}
      </text>
    </g>
  )
}

// The land of an empty cell: a surface and the plants and stones that the place of the cell gives. The far level of
// detail has no small plants.
const Land = ({ lod, ids, cell, scenery }: Sprites & { cell: Cell; scenery?: Scenery }) => {
  const made = scenery !== undefined && ids.has(`t${lod}-prop-oak-0-object`)
  const [cx, cy] = centreOf(cell)
  // water has no object: a boat shows only next to a settlement (see hasBoat)
  if (cell.land === 'W') return null
  return (
    <>
      <Tile lod={lod} ids={ids} id={made ? scenery.surface : tileOfLand(cell.land)} layer="object" cell={cell} />
      {made &&
        map(
          (prop: Prop) => {
            const [x, y] = pointOf(cell, scenery.surface, prop)
            return (
              <use
                key={`${prop.x},${prop.y}`}
                href={`#t${lod}-prop-${prop.name}-object`}
                transform={`translate(${cx + x} ${cy + y}) scale(${prop.scale}) translate(${-ANCHOR[0]} ${-ANCHOR[1]})`}
              />
            )
          },
          filter(({ small }: Prop) => lod > 0 || !small, scenery.props)
        )}
    </>
  )
}

type ObjectsProps = Sprites & { town: Town; colours: string[]; fresh: Set<string> }

export const Objects = memo(({ town, lod, ids, colours, fresh }: ObjectsProps) => {
  const isCloister = isCloisterAt(town)
  const sceneries = useMemo(() => {
    const byKey = new Map(map((cell): [string, Cell] => [keyOf(cell), cell], town.cells))
    const near = (col: number, row: number) => byKey.get(`${col},${row}`)
    return new Map(map((cell): [string, Scenery | undefined] => [keyOf(cell), sceneryOf(cell, near)], town.cells))
  }, [town])
  return (
    <g>
      {map((cell) => {
        const info = cell.code === undefined ? undefined : infoOf(cell.code)
        const [before, after] = isWild(cell) ? [[], []] : wallsOf(isCloister, cell)
        const wall = (id: string) => <Tile key={id} lod={lod} ids={ids} id={id} layer="object" cell={cell} />
        return (
          <g
            key={keyOf(cell)}
            className={isWild(cell) ? classes.ink : fresh.has(keyOf(cell)) ? classes.pop : undefined}
            style={isWild(cell) ? undefined : { color: colours[cell.pi ?? 0] }}
          >
            {map(wall, before)}
            {info === undefined && <Land lod={lod} ids={ids} cell={cell} scenery={sceneries.get(keyOf(cell))} />}
            {hasBoat(town, cell) && <Tile lod={lod} ids={ids} id="boat" layer="object" cell={cell} />}
            {info !== undefined && info.tile !== undefined && (
              <Tile lod={lod} ids={ids} id={info.tile} layer="object" cell={cell} />
            )}
            {info !== undefined && info.tile === undefined && <Sign cell={cell} name={info.name} />}
            {map(wall, after)}
            {cell.clergy && <Seated cell={cell} clergy={cell.clergy} />}
          </g>
        )
      }, town.cells)}
    </g>
  )
})
Objects.displayName = 'Objects'

// ---- free clergy: small people that walk slowly on the land of their player -------------------------------------

export type Walker = { id: string; pi: number; at: [number, number]; to: [number, number]; rest: number }
export type WalkerStore = RefObject<Map<string, Walker>>

export const walkerPoint = ({ at }: Pick<Walker, 'at'>): [number, number] => [
  ((at[1] - at[0]) * TILE_WIDTH) / 2,
  (-(at[0] + at[1]) * TILE_HEIGHT) / 2,
]

// a small generator with a fixed seed, so that the people walk the same way each time
const generator = (seed: number) => {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    const t = Math.imul(a ^ (a >>> 15), 1 | a)
    const u = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((u ^ (u >>> 14)) >>> 0) / 4294967296
  }
}

const WALKABLE = ['P', 'H', 'C']
const SPEED = 0.22

type WalkersProps = {
  town: Town
  clergy: string[][]
  colours: string[]
  storeRef: WalkerStore
  // true when the people must not move (the user asked for less motion)
  still: boolean
}

export const Walkers = ({ town, clergy, colours, storeRef, still }: WalkersProps) => {
  const nodes = useRef(new Map<string, SVGGElement>())
  const random = useRef(generator(2952))

  useEffect(() => {
    const spot = (pi: number): [number, number] => {
      const own = filter((cell: Cell) => cell.pi === pi && WALKABLE.includes(cell.land), town.land)
      const cell = own[Math.floor(random.current() * own.length)] ?? { col: 0, row: town.bases[pi] }
      return [cell.col + (random.current() - 0.5) * 0.6, cell.row + (random.current() - 0.5) * 0.6]
    }
    const onOwnLand = ([col, row]: [number, number], pi: number) => town.at(Math.round(col), Math.round(row))?.pi === pi
    const place = (walker: Walker) => {
      const node = nodes.current.get(walker.id)
      const [x, y] = walkerPoint(walker)
      node?.setAttribute('transform', `translate(${x} ${y})`)
      const toLeft = walker.to[1] - walker.to[0] - (walker.at[1] - walker.at[0]) < 0
      node?.firstElementChild?.setAttribute('transform', toLeft ? 'scale(-1 1)' : '')
    }
    // keep the people who are still free, and put new people on a random cell of their land
    const walkers = chain(
      (pi: number) =>
        map((id: string): Walker => {
          const old = storeRef.current.get(id)
          if (old === undefined || !onOwnLand(old.at, pi))
            return { id, pi, at: spot(pi), to: spot(pi), rest: 1 + random.current() * 2 }
          return onOwnLand(old.to, pi) ? old : { ...old, to: spot(pi) }
        }, clergy[pi]),
      range(0, clergy.length)
    )
    storeRef.current = new Map(map((walker): [string, Walker] => [walker.id, walker], walkers))
    walkers.forEach(place)
    if (still) return undefined

    let frame = 0
    let before = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - before) / 1000)
      before = now
      storeRef.current.forEach((walker) => {
        if (walker.rest > 0) {
          walker.rest -= dt
          return
        }
        const d = [walker.to[0] - walker.at[0], walker.to[1] - walker.at[1]]
        const length = Math.hypot(d[0], d[1])
        const go = SPEED * dt
        if (length <= go) {
          walker.at = walker.to
          walker.to = spot(walker.pi)
          walker.rest = 1 + random.current() * 4
        } else {
          walker.at = [walker.at[0] + (d[0] / length) * go, walker.at[1] + (d[1] / length) * go]
        }
        place(walker)
      })
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [town, clergy, storeRef, still])

  return (
    <g>
      {chain(
        (pi: number) =>
          map((id: string) => {
            const prior = isPrior(id)
            return (
              <g
                key={id}
                ref={(node) => {
                  if (node) nodes.current.set(id, node)
                  else nodes.current.delete(id)
                }}
                style={{ color: colours[pi] }}
              >
                <g>
                  <use
                    href={`#${prior ? PRIOR : LAY_BROTHER}`}
                    x={-16}
                    y={-30}
                    transform={`scale(${prior ? 2.3 : 2})`}
                  />
                </g>
                <path
                  className={classes.pointer}
                  d={`M0 ${prior ? -52 : -44} l-12 -20 q12 -7 24 0 Z`}
                  fill="currentColor"
                  stroke="#3a2f28"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                />
              </g>
            )
          }, clergy[pi]),
        range(0, clergy.length)
      )}
    </g>
  )
}
