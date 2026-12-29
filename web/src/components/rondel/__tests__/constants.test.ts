import { all, chain, map, pipe, split, values } from 'ramda'
import { GameCommandConfigParams } from 'hathora-et-labora-game'
import { describe as d, it as test, expect } from '../../../testHelpers'
import { INCOME_HALF_WIDTH, INCOME_RADIUS, rot, viewBox } from '../constants'

type Point = [number, number]

const incomeCorners: Point[] = [
  [-INCOME_HALF_WIDTH, -INCOME_RADIUS],
  [INCOME_HALF_WIDTH, -INCOME_RADIUS],
]

const rotate =
  (degrees: number) =>
  ([x, y]: Point): Point => {
    const theta = (degrees * Math.PI) / 180
    return [x * Math.cos(theta) - y * Math.sin(theta), x * Math.sin(theta) + y * Math.cos(theta)]
  }

const allCorners: Point[] = chain((degrees) => map(rotate(Number(degrees)), incomeCorners), values(rot))

const contains =
  (box: string) =>
  ([x, y]: Point): boolean => {
    const [left, top, width, height] = pipe(split(' '), map(Number))(box)
    return x >= left && x <= left + width && y >= top && y <= top + height
  }

const config = (players: 1 | 2 | 3 | 4, length: 'short' | 'long'): GameCommandConfigParams => ({
  players,
  length,
  country: 'france',
})

d('viewBox', () => {
  test('shows all income tiles for 3 players, short', () =>
    expect(all(contains(viewBox(config(3, 'short'))), allCorners)).toBe(true))
  test('shows all income tiles for 4 players, short', () =>
    expect(all(contains(viewBox(config(4, 'short'))), allCorners)).toBe(true))
  test('does not change for games without income tiles', () =>
    expect(
      map(viewBox, [config(1, 'long'), config(2, 'short'), config(2, 'long'), config(3, 'long'), config(4, 'long')])
    ).toStrictEqual(Array(5).fill('-210.5 -210.5 420 420')))
  test('has a value before the game has a config', () => expect(viewBox()).toBe('-210.5 -210.5 420 420'))
})
