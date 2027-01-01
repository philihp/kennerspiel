import { describe, it, expect } from '../testHelpers'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { BuildingEnum, GameState } from '../types'
import { control } from '../control'
import { map, reduce, split } from 'ramda'

const play = reduce<string[], GameState>((state, move) => reducer(state, move)!)

describe('priory after cloister garden (issue #1243)', () => {
  const s1 = play(
    initialState,
    map(split(' '), [
      'CONFIG 3 france long',
      'START 29470 R B G',
      'BUILD G01 3 1',
      'COMMIT',
      'FELL_TREES 2 0 Jo',
      'COMMIT',
      'FELL_TREES 2 0',
      'COMMIT',
      'USE LG3',
      'COMMIT',
      'BUILD G02 3 1',
      'USE G02 GnPnSh Pn',
      'BUY_PLOT 0 COAST',
      'COMMIT',
      'USE LR1',
      'COMMIT',
      'BUILD F09 3 0',
      'USE F09',
      'USE G01',
    ])
  )

  it('does not accept the cloister garden a second time', () => {
    expect(reducer(s1, ['USE', 'F09'])).toBeUndefined()
  })

  it('offers only the buildings that the reducer accepts', () => {
    expect(control(s1, ['USE']).completion).toStrictEqual(['G02'])
  })

  it('does not offer USE when the only building was already used', () => {
    const s2: GameState = { ...s1, frame: { ...s1.frame!, usableBuildings: [BuildingEnum.CloisterGarden] } }
    expect(control(s2, []).completion).not.toContain('USE')
    expect(control(s2, ['USE']).completion).toStrictEqual([])
  })
})
