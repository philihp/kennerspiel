import { describe as d, it as test, expect } from '../../../testHelpers'
import { map } from 'ramda'
import { foodValue } from '../util'

d('foodValue', () => {
  test('counts each type of food', () =>
    expect(map(foodValue, ['', 'Gn', 'Fl', 'Sh', 'Gp', 'Ma', 'Br', 'Mt', 'Be', 'Wn', 'Wh', 'Pn', 'Ni'])).toStrictEqual([
      0, 1, 1, 2, 1, 1, 3, 5, 5, 1, 2, 1, 5,
    ]))

  test('does not count energy', () => expect(foodValue('FlFlWoPtCoSw')).toBe(2))
})
