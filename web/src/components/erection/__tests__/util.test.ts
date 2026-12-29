import { describe as d, it as test, expect } from '../../../testHelpers'
import { map } from 'ramda'
import { foodValue, innCoins } from '../util'

d('foodValue', () => {
  test('counts each type of food', () =>
    expect(map(foodValue, ['', 'Gn', 'Fl', 'Sh', 'Gp', 'Ma', 'Br', 'Mt', 'Be', 'Wn', 'Wh', 'Pn', 'Ni'])).toStrictEqual([
      0, 1, 1, 2, 1, 1, 3, 5, 5, 1, 2, 1, 5,
    ]))

  test('does not count energy', () => expect(foodValue('FlFlWoPtCoSw')).toBe(2))
})

d('innCoins', () => {
  test('gives 1 coin for each flour', () => expect(map(innCoins, ['Fl', 'FlFl', 'FlFlGn'])).toStrictEqual([1, 2, 3]))

  test('sells one wine for 6 coins, and more wine as food', () =>
    expect(map(innCoins, ['Wn', 'FlWn', 'WnWn'])).toStrictEqual([6, 7, 7]))

  test('counts a maximum of 7 food', () => expect(map(innCoins, ['MtMt', 'MtMtWn'])).toStrictEqual([7, 13]))
})
