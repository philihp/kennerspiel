import { describe as d, it as test, expect } from '../../../testHelpers'
import { Tableau } from 'hathora-et-labora-game'
import { PlayerColor } from 'hathora-et-labora-game/dist/types'
import { coordinatesOn } from '../coordinatesOn'

const player = (color: PlayerColor): Tableau => ({ color }) as unknown as Tableau
const players = [PlayerColor.White, PlayerColor.Blue, PlayerColor.Green, PlayerColor.Red].map(player)
const colors = (active: boolean, landscapes?: number[]) =>
  players.filter(coordinatesOn(active, players, landscapes)).map(({ color }) => color)

d('coordinatesOn', () => {
  // game c857db26: Red work-contracts the Carpentry of White, the engine gives [3]
  test('only the landscapes that the engine names', () => expect(colors(true, [3])).toStrictEqual([PlayerColor.Red]))
  test('more than one landscape', () =>
    expect(colors(true, [0, 1, 2])).toStrictEqual([PlayerColor.White, PlayerColor.Blue, PlayerColor.Green]))
  test('no landscape when the engine names none', () => expect(colors(true, [])).toStrictEqual([]))
  test('no landscape when landscapes is missing', () => expect(colors(true)).toStrictEqual([]))
  test('no landscape when the viewer cannot act', () => expect(colors(false, [3])).toStrictEqual([]))
})
