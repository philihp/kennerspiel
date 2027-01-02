import { describe as d, it as test, expect } from '../../testHelpers'
import { last } from 'ramda'
import { PlayerColor } from '@kennerspiel/ora/dist/types'
import { gameStates, gameStatesWith, moveColors } from '../moveColors'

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

  test('gives undefined states after a refused command, and does not throw', () => {
    const states = gameStates(['CONFIG 1 france long', 'START 69979 W', 'BUILD G99 9 9', 'COMMIT', 'NOT_A_COMMAND'])
    expect(states).toHaveLength(6)
    expect(states[2]).toBeDefined()
    expect(states.slice(3)).toStrictEqual([undefined, undefined, undefined])
  })

  test('replays with the reducer that it is given', () => {
    const seen: string[][] = []
    const reduce = (state: unknown, command: string[]) => {
      seen.push(command)
      return state as ReturnType<typeof gameStates>[number]
    }
    gameStatesWith(reduce)(['CONFIG 1 france long', 'START 69979 W'])
    expect(seen).toStrictEqual([
      ['CONFIG', '1', 'france', 'long'],
      ['START', '69979', 'W'],
    ])
  })
})
