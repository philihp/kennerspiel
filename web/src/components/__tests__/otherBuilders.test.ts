import { describe as d, it as test, expect } from '../../testHelpers'
import { PlayerColor } from 'hathora-et-labora-game/dist/types'
import { buildersLabel, otherBuilders } from '../otherBuilders'

const { Red: R, Green: G, Blue: B } = PlayerColor

d('otherBuilders', () => {
  test('leaves out the one seat of the viewer', () => expect(otherBuilders([R], [R, G])).toStrictEqual([G]))
  test('shows all players to a spectator', () => expect(otherBuilders([], [R, G])).toStrictEqual([R, G]))
  test('shows all players to a viewer with more seats', () =>
    expect(otherBuilders([R, G], [R, G, B])).toStrictEqual([R, G, B]))
  test('is empty when nobody can build', () => expect(otherBuilders([R], undefined)).toStrictEqual([]))
})

d('buildersLabel', () => {
  test('is empty for nobody', () => expect(buildersLabel([])).toBe(''))
  test('names the colors', () => expect(buildersLabel([R, B])).toBe('Red, Blue can build this'))
})
