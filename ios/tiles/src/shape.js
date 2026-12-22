import { chain, curry, join, map, pipe, toPairs } from 'ramda'
import { CANVAS } from './standard.js'

// A drawing is a list of shapes, in draw order. A shape is data; `document` writes the SVG text.
// The placeholders use only polygon, polyline and ellipse, with solid fill, stroke and opacity.
// This is inside the SVG subset of the tile standard (no CSS, text, filter, gradient, clip, mask, use).

export const polygon = curry((style, points) => ({ tag: 'polygon', points, style }))

export const polyline = curry((style, points) => ({ tag: 'polyline', points, style: { fill: 'none', ...style } }))

export const ellipse = curry((style, [cx, cy], [rx, ry]) => ({ tag: 'ellipse', cx, cy, rx, ry, style }))

const ATTRIBUTE = {
  fill: 'fill',
  stroke: 'stroke',
  strokeWidth: 'stroke-width',
  strokeLinejoin: 'stroke-linejoin',
  strokeLinecap: 'stroke-linecap',
  opacity: 'opacity',
}

const fixed = (n) => String(Number(n.toFixed(2)))

const value = (v) => (typeof v === 'number' ? fixed(v) : v)

const attributes = pipe(
  map(([name, v]) => `${name}="${value(v)}"`),
  join(' ')
)

const styleAttributes = pipe(
  toPairs,
  map(([key, v]) => [ATTRIBUTE[key], v])
)

const pointList = pipe(map(pipe(map(fixed), join(','))), join(' '))

const geometry = ({ tag, points, cx, cy, rx, ry }) =>
  tag === 'ellipse' ? toPairs({ cx, cy, rx, ry }) : [['points', pointList(points)]]

export const element = (shape) => `<${shape.tag} ${attributes([...geometry(shape), ...styleAttributes(shape.style)])}/>`

/** The SVG text of one tile layer. */
export const document = (shapes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS.width} ${CANVAS.height}">\n${join('\n', map(element, shapes))}\n</svg>\n`

/** The points that limit a shape: [x, y] pairs. The tests use them to check that art stays in the canvas. */
export const extent = ({ tag, points, cx, cy, rx, ry }) =>
  tag === 'ellipse'
    ? [
        [cx - rx, cy - ry],
        [cx + rx, cy + ry],
      ]
    : points

export const extents = chain(extent)
