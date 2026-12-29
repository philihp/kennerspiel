import { describe as d, it as test, expect } from '../../testHelpers'
import { GameState } from 'hathora-et-labora-game'
import { last } from 'ramda'
import { gameStates } from '@/components/moveColors'
import { compose } from '../compose'

const stateAfter = (...moves: string[]) =>
  last(gameStates(['CONFIG 2 france long', 'START 98369 R W', ...moves])) as GameState

d('compose', () => {
  test('COMMIT is complete with one click', () =>
    expect(compose(stateAfter('CUT_PEAT 0 0'), [], 'COMMIT')).toStrictEqual({ partial: ['COMMIT'], complete: true }))

  test('a command that needs a parameter is not complete', () =>
    expect(compose(stateAfter(), [], 'BUILD')).toStrictEqual({ partial: ['BUILD'], complete: false }))

  test('a build is complete only when it has a location', () => {
    expect(compose(stateAfter(), ['BUILD'], 'G07').complete).toBe(false)
    expect(compose(stateAfter(), ['BUILD', 'G07'], '3 0')).toStrictEqual({
      partial: ['BUILD', 'G07', '3', '0'],
      complete: true,
    })
  })

  test('an optional joker stops the move until the player chooses', () => {
    const partial = ['CUT_PEAT', '0', '0']
    expect(compose(stateAfter(), ['CUT_PEAT', '0'], '0')).toStrictEqual({ partial, complete: false })
    expect(compose(stateAfter(), partial, '')).toStrictEqual({ partial, complete: true })
    expect(compose(stateAfter(), partial, 'Jo')).toStrictEqual({ partial: [...partial, 'Jo'], complete: true })
  })

  test('an empty choice does not complete a command that needs more', () =>
    expect(compose(stateAfter(), ['BUILD'], '')).toStrictEqual({ partial: ['BUILD'], complete: false }))
})
