import { describe as d, it as test, expect } from '../../testHelpers'
import { last } from 'ramda'
import { PlayerColor } from 'hathora-et-labora-game/dist/types'
import { gameStates, moveColors } from '../moveColors'

d('moveColors', () => {
  test('gives no colors before the game starts', () =>
    expect(moveColors(gameStates(['CONFIG 2 france long', 'START 42 R B']))).toStrictEqual([]))

  test('gives the color of the player who made each move', () => {
    const commands = [
      'CONFIG 2 france long',
      'START 98369 R W',
      'BUILD G07 3 0',
      'USE G07 Pt',
      'COMMIT',
      'FELL_TREES 2 0',
      'COMMIT',
      'USE LR1',
      'COMMIT',
    ]
    const { White: W, Red: R } = PlayerColor
    const states = gameStates(commands)
    expect(states).toHaveLength(commands.length + 1)
    expect(last(states)).toBeDefined()
    expect(moveColors(states)).toStrictEqual([W, W, W, W, W, R, R])
  })

  test('gives the color of the solo player', () =>
    expect(moveColors(gameStates(['CONFIG 1 france long', 'START 69979 W', 'USE LW1', 'COMMIT']))).toStrictEqual([
      PlayerColor.White,
      PlayerColor.White,
    ]))
})
