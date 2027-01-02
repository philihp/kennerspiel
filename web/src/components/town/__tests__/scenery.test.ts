import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { all, equals, map, range, uniq } from 'ramda'
import { hash, liftAt, noise, sceneryOf } from '../scenery'

const none = () => undefined
const plains = (col: number, row: number, pi?: number) => ({ col, row, land: 'P', pi })

describe('scenery', () => {
  it('gives numbers from 0 to 1, the same each time', () => {
    const numbers = map((n) => hash(n, -n * 3, 5), range(0, 200))
    assert.ok(all((n) => n >= 0 && n < 1, numbers))
    assert.equal(hash(3, 4, 5), hash(3, 4, 5))
    assert.ok(uniq(numbers).length > 190)
  })

  it('makes noise that is smooth', () => {
    assert.ok(Math.abs(noise(2.5, 7.25, 1) - noise(2.51, 7.25, 1)) < 0.05)
  })

  it('makes the same land for the same cell', () => {
    assert.deepEqual(sceneryOf(plains(1, -3), none), sceneryOf(plains(1, -3), none))
  })

  it('makes different land for different cells', () => {
    const lands = map((col) => sceneryOf(plains(col, -2), none), range(0, 5))
    assert.equal(uniq(lands).length, 5)
  })

  it('makes no land for a cell with a building, and for water', () => {
    assert.equal(sceneryOf({ ...plains(0, 0, 0), code: 'G01' }, none), undefined)
    assert.equal(sceneryOf({ col: -2, row: 0, land: 'W' }, none), undefined)
  })

  it('keeps the plants of a player off the lane, and gives open country no lane', () => {
    const own = map((col) => sceneryOf(plains(col, 0, 0), none), range(0, 5))
    assert.ok(all((land) => all(({ y }) => y < 6.8, land?.props ?? []), own))
    assert.ok(all((land) => land?.surface.startsWith('land-plains-') ?? false, own))
    assert.ok(sceneryOf(plains(2, -9), none)?.surface.startsWith('land-wild-'))
  })

  it('draws the far things first', () => {
    const depths = map(({ x, y }) => x + y, sceneryOf(plains(2, -9), none)?.props ?? [])
    assert.ok(
      equals(
        depths,
        [...depths].sort((a, b) => a - b)
      )
    )
  })

  it('puts more trees next to a forest', () => {
    const trees = (near: Parameters<typeof sceneryOf>[1]) =>
      range(0, 40).reduce(
        (count, n) =>
          count +
          (sceneryOf(plains(n % 5, -Math.floor(n / 5), 0), near)?.props.filter(
            ({ small, name }) => !small && !name.startsWith('rock')
          ).length ?? 0),
        0
      )
    assert.ok(trees(() => ({ land: 'P', code: 'LFO' })) > trees(none))
  })

  it('reads the height between the points of the grid', () => {
    const grid = map((n) => Math.floor(n / 21), range(0, 441))
    assert.equal(liftAt(grid, 5, 3), 10)
    assert.equal(liftAt(grid, 5.25, 3), 10.5)
    assert.equal(liftAt(undefined, 5, 3), 0)
  })
})
