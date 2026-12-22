import { clamp, concat, curry, join, map, pipe, zipWith } from 'ramda'

/** The ink of the outlines. The final tiles use the same colour. */
export const INK = '#3a2a20'
const SHADOW = '#4a4266'
const LIGHT = '#fffaea'

const channels = (hex) => map((at) => parseInt(hex.slice(at, at + 2), 16), [1, 3, 5])

const twoDigits = (n) => n.toString(16).padStart(2, '0')

const toHex = pipe(map(pipe(Math.round, clamp(0, 255), twoDigits)), join(''), concat('#'))

/** Mixes two colours: t = 0 gives a, t = 1 gives b. */
export const mix = curry((a, b, t) => toHex(zipWith((x, y) => x + (y - x) * t, channels(a), channels(b))))

/** A face in the light (k > 1) or in the shade (k < 1). */
export const shade = curry((k, hex) => (k < 1 ? mix(hex, SHADOW, (1 - k) * 0.8) : mix(hex, LIGHT, (k - 1) * 0.8)))

/** The seat colour of the owner. The engine puts the colour of the player in its place. */
export const SEAT = 'currentColor'

/**
 * A placeholder is a model that nobody painted: pale walls and pale roofs on the parchment of the Charter map.
 * Thus the player sees at once which tiles do not have their final art.
 */
export const PALETTE = {
  plaster: '#f2e8cf',
  stone: '#e2dccd',
  tile: '#dbb7a2',
  thatch: '#e2cf9c',
  slate: '#b6bfcd',
  timber: '#bfa687',
  door: '#7d6a59',
  glass: '#96a3b1',
  rock: '#bfb9ad',
  leaf: '#abc698',
  leafDark: '#93b287',
  pine: '#8fb09b',
  trunk: '#a08a72',
  soil: '#cfba96',
  cloth: '#f4ecd8',
  path: '#d7c29a',
  pathEdge: '#8a7a60',
}
