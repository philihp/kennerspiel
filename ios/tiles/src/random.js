import { curry, reduce, times } from 'ramda'

/** A number from a text. The same text always gives the same number. */
export const hash = (text) =>
  reduce((accum, char) => Math.imul(accum ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261, text)

const scramble = (a) => {
  const b = Math.imul(a ^ (a >>> 15), 1 | a)
  const c = (b + Math.imul(b ^ (b >>> 7), 61 | b)) ^ b
  return ((c ^ (c >>> 14)) >>> 0) / 4294967296
}

/** The n-th number of a seed, from 0 to 1. There is no state: the same seed and n always give the same number. */
export const roll = curry((seed, n) => scramble((seed + Math.imul(n + 1, 0x6d2b79f5)) | 0))

export const rolls = curry((seed, count) => times(roll(seed), count))

export const between = curry((low, high, t) => low + (high - low) * t)

export const pick = curry((options, t) => options[Math.min(options.length - 1, Math.floor(t * options.length))])
