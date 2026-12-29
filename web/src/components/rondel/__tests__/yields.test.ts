import { describe as d, it as test, expect } from '../../../testHelpers'
import { GameCommandConfigParams, Rondel } from 'hathora-et-labora-game'
import { rondelYields } from '../yields'

const config: GameCommandConfigParams = { players: 4, length: 'long', country: 'france' }
const rondel: Rondel = {
  pointingBefore: 3,
  wood: 3,
  peat: 2,
  clay: 0,
  coin: 12,
  sheep: 1,
  grain: 4,
  joker: 0,
}

d('rondelYields', () => {
  test('gives the building token first, then the joker', () =>
    expect(rondelYields('LR1', rondel, config)).toStrictEqual([
      { token: 'clay', amount: 4 },
      { token: 'joker', amount: 4 },
    ]))

  test('gives both sheep and grain for the farmyard, and wraps around the wheel', () =>
    expect(rondelYields('LG2', rondel, config)).toStrictEqual([
      { token: 'sheep', amount: 3 },
      { token: 'grain', amount: 10 },
      { token: 'joker', amount: 4 },
    ]))

  test('gives zero when the token is at the arm', () =>
    expect(rondelYields('LFO', rondel, config)).toStrictEqual([
      { token: 'wood', amount: 0 },
      { token: 'joker', amount: 4 },
    ]))

  test('uses the arm of the short 2 player game', () =>
    expect(rondelYields('LW3', rondel, { ...config, players: 2, length: 'short' })).toStrictEqual([
      { token: 'coin', amount: 3 },
      { token: 'joker', amount: 2 },
    ]))

  test('leaves out tokens that are not on the rondel', () => {
    expect(rondelYields('G22', rondel, config)).toStrictEqual([{ token: 'joker', amount: 4 }])
    expect(rondelYields('LMO', { pointingBefore: 3, peat: 2 }, config)).toStrictEqual([{ token: 'peat', amount: 2 }])
  })

  test('gives only the joker for buildings that only go by the joker', () => {
    expect(rondelYields('F33', { ...rondel, joker: 1 }, config)).toStrictEqual([{ token: 'joker', amount: 3 }])
    expect(rondelYields('I33', { ...rondel, joker: 1 }, config)).toStrictEqual([{ token: 'joker', amount: 3 }])
  })

  test('is empty for other buildings, and before the game has a rondel', () => {
    expect(rondelYields('G01', rondel, config)).toStrictEqual([])
    expect(rondelYields('SR1', rondel, config)).toStrictEqual([])
    expect(rondelYields('LR1', undefined, config)).toStrictEqual([])
  })
})
