import { keys, range, reduce } from 'ramda'
import { describe, it, expect } from '../../../testHelpers'
import { control } from '../../../control'
import { reducer } from '../../../reducer'
import { initialState } from '../../../state'
import { GameCommandConfigParams, GameState, GameStatusEnum, PlayerColor } from '../../../types'
import { nextFrame } from '../../frame'
import { nextFrame4Short } from '../nextFrame4Short'

describe('board/frame/nextFrame4Short', () => {
  it('gives a nice flow', () => {
    const c1 = {
      players: 4,
      length: 'short',
    } as GameCommandConfigParams
    const s1 = {
      config: c1,
      players: [
        { color: PlayerColor.Red },
        { color: PlayerColor.Blue },
        { color: PlayerColor.Green },
        { color: PlayerColor.White },
      ],
      frame: {
        round: 1,
        next: 2,
        activePlayerIndex: 0,
      },
    } as GameState
    const s2 = control(s1, ['CONVERT'], 0)
    expect(s2.flow.map(({ round, player, bonus, settle }) => [round, player, bonus, settle])).toStrictEqual([
      [1, 'R', false, false],
      [1, 'B', false, false],
      [1, 'G', false, false],
      [1, 'W', false, false],
      [1, 'R', false, false],
      [2, 'B', false, false],
      [2, 'G', false, false],
      [2, 'W', false, false],
      [2, 'R', false, false],
      [2, 'B', false, false],
      [2, 'G', false, true],
      [2, 'W', false, true],
      [2, 'R', false, true],
      [2, 'B', false, true],
      [3, 'G', false, false],
      [3, 'W', false, false],
      [3, 'R', false, false],
      [3, 'B', false, false],
      [3, 'G', false, false],
      [4, 'W', false, false],
      [4, 'R', false, false],
      [4, 'B', false, false],
      [4, 'G', false, false],
      [4, 'W', false, false],
      [4, 'R', false, true],
      [4, 'B', false, true],
      [4, 'G', false, true],
      [4, 'W', false, true],
      [5, 'R', false, false],
      [5, 'B', false, false],
      [5, 'G', false, false],
      [5, 'W', false, false],
      [5, 'R', false, false],
      [6, 'B', false, false],
      [6, 'G', false, false],
      [6, 'W', false, false],
      [6, 'R', false, false],
      [6, 'B', false, false],
      [6, 'G', false, true],
      [6, 'W', false, true],
      [6, 'R', false, true],
      [6, 'B', false, true],
      [7, 'G', false, false],
      [7, 'W', false, false],
      [7, 'R', false, false],
      [7, 'B', false, false],
      [7, 'G', false, false],
      [8, 'W', false, false],
      [8, 'R', false, false],
      [8, 'B', false, false],
      [8, 'G', false, false],
      [8, 'W', false, false],
      [8, 'R', false, true],
      [8, 'B', false, true],
      [8, 'G', false, true],
      [8, 'W', false, true],
      [9, 'R', false, false],
      [9, 'B', false, false],
      [9, 'G', false, false],
      [9, 'W', false, false],
      [9, 'R', false, false],
      [10, 'B', false, false],
      [10, 'G', false, false],
      [10, 'W', false, false],
      [10, 'R', false, false],
      [10, 'B', false, false],
      [11, 'G', false, false],
      [11, 'W', false, false],
      [11, 'R', false, false],
      [11, 'B', false, false],
      [11, 'G', false, false],
      [12, 'W', false, false],
      [12, 'R', false, false],
      [12, 'B', false, false],
      [12, 'G', false, false],
      [12, 'W', false, false],
      [12, 'R', true, false],
      [12, 'B', true, false],
      [12, 'G', true, false],
      [12, 'W', true, false],
      [12, 'R', false, true],
      [12, 'B', false, true],
      [12, 'G', false, true],
      [12, 'W', false, true],
    ])
  })

  it('gets to the end of the game', () => {
    const start = reduce(
      (state: GameState, command: string) => reducer(state, command.split(' ')) as GameState,
      initialState,
      ['CONFIG 4 france short', 'START 42 R G B W']
    )
    const end = reduce(
      (state: GameState) => nextFrame(state) as GameState,
      start,
      range(1, keys(nextFrame4Short).length)
    )
    expect(end.status).toBe(GameStatusEnum.FINISHED)
  })
})
