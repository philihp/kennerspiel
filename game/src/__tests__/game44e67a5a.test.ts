import { reduce, split } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { control } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { BuildingEnum, GameState, Tile } from '../types'

// https://kennerspiel.com/instance/44e67a5a-0b0d-4d88-97f9-c773b637b39e
// up to the start of the neutral building phase of settlement C
const MOVES = `CONFIG 1 france long
START 20354 R
FELL_TREES 2 0
COMMIT
USE LR2 Gn
COMMIT
USE LR3
COMMIT
BUILD F03 3 0
USE F03 Pn
COMMIT
CUT_PEAT 0 0
COMMIT
CUT_PEAT 0 1 Jo
COMMIT
USE LR1
COMMIT
BUILD G07 0 0
USE G07 PtPtPtPtPtPtPtPt
COMMIT
BUILD G06 0 1
COMMIT
USE G06 CoCoCo
BUY_DISTRICT 2 HILLS
COMMIT
FELL_TREES 2 2
COMMIT
BUILD F09 3 1
USE F09
USE F03 Pn
COMMIT
USE G06 CoCoCo
COMMIT
WORK_CONTRACT G13 Pn
USE G13 PnPn
COMMIT
BUY_PLOT 1 COAST
BUILD F04 3 2
COMMIT
BUILD F11 -1 2
COMMIT
BUILD G01 4 2
COMMIT
USE G01
USE F09
USE F04 GnGnGnGnGnGnGn
COMMIT
USE F09
USE F03 Pn
COMMIT
FELL_TREES 1 2
COMMIT
USE F04 GnGnGnGnGnGnGn
COMMIT
BUILD F05 1 2
USE F05 BrBrCoCoFlFlFlFlFlFlFlFlFlFlFlFlFlFlWo
COMMIT
BUILD G02 3 1
BUILD F08 0 1
BUILD G12 1 1
WORK_CONTRACT F08 Pn
USE F08 GnPnSwWo
SETTLE SR2 2 2 BrCo
COMMIT
USE F09
USE LR2 Sh
COMMIT
BUY_DISTRICT 3 PLAINS
USE G01
USE F08 GnPnSwWo
COMMIT
WORK_CONTRACT LW2 Pn
USE LW2 Gn
COMMIT
CUT_PEAT 0 2
COMMIT
WORK_CONTRACT LW1 Pn
USE LW1
COMMIT
WORK_CONTRACT LW3 Pn
USE LW3
COMMIT
BUY_DISTRICT 4 HILLS
BUILD G19 2 0
USE G19 ShShShShShShShShShShSwSwSwSwSwSwSwSwSwSw
COMMIT
FELL_TREES 2 4 Jo
COMMIT
BUILD F15 1 0
BUILD G16 3 0
BUILD F17 2 0
BUILD G18 3 1
WORK_CONTRACT F17 Pn
USE F17 PnPnPnBo
SETTLE SR5 3 3 MtWo
COMMIT
USE G07 PtPtPtPtPtPtPt
COMMIT
WORK_CONTRACT G12 Pn
USE G12 MtMtCoCo
COMMIT
USE F09
USE F03 Pn
COMMIT
BUILD F21 2 3
USE F21 GpGpGpGpGpWn
COMMIT
USE LR1
COMMIT
BUILD F24 4 3
USE F24 BrBrWnWn
COMMIT
USE G01
USE F24 BrBrWnWn
COMMIT
BUY_PLOT -1 COAST
FELL_TREES 1 4
COMMIT
BUILD G26 -1 -1
USE G26 WoWo
COMMIT
USE LR1 Jo
COMMIT
WORK_CONTRACT G18 PnPn
USE G18 ClClClSnCoWo
COMMIT
USE F09
USE F04 GnGnGnGnGnGnGn
COMMIT`

const play = (moves: string[], state: GameState): GameState | undefined =>
  reduce(
    (accum, move) => accum && (reducer(accum, split(' ', move)) as GameState | undefined),
    state as GameState | undefined,
    moves
  )

describe('game 44e67a5a (issue #1531)', () => {
  // lay brothers are at G12 (1 1) and G18 (3 1)
  const s0 = play(split('\n', MOVES), initialState)!

  it('does not offer spaces that a neutral clergyman occupies', () => {
    expect(control(s0, ['BUILD', 'F20']).completion).toStrictEqual(['0 0', '1 0', '4 0', '0 1', '2 1'])
    expect(control(s0, ['BUILD', 'F20', '3']).completion).toStrictEqual([])
    expect(control(s0, ['BUILD', 'F20', '0']).completion).toStrictEqual(['0', '1'])
  })

  it('does not allow a neutral building over an occupied building', () => {
    expect(play(['BUILD F20 1 1'], s0)).toBeUndefined()
  })

  it('lets the neutral prior use each new building that is not replaced', () => {
    const s1 = play(['BUILD F20 0 1', 'BUILD G22 4 0', 'BUILD F23 4 1', 'BUILD F25 0 1'], s0)!
    expect(control(s1, ['WORK_CONTRACT']).completion).toStrictEqual(['G22', 'F23', 'F25'])
    expect(play(['WORK_CONTRACT F25 PnPn'], s1)!.players![1].landscape[1][2]).toStrictEqual(['P', 'F25', 'PRIW'])
  })

  it('allows an occupied space when there is no other space, but not a work contract there', () => {
    // the only cloister building is occupied, and there is no empty space
    const landscape = [
      [[], [], ['P', 'G13'], ['P', 'G07'], ['P', 'G12'], ['P', 'F08'], ['H', 'LW1'], [], []],
      [[], [], ['P', 'F05'], ['P', 'F20'], ['P', 'LW2'], ['P', 'F11'], ['P', 'LW3', 'LB1W'], [], []],
    ] as Tile[][]
    const s1: GameState = {
      ...s0,
      buildings: [BuildingEnum.CloisterGarden],
      players: [s0.players![0], { ...s0.players![1], landscape }],
    }
    expect(control(s1, ['BUILD', 'F09']).completion).toStrictEqual(['4 1'])
    const s2 = play(['BUILD F09 4 1'], s1)!
    expect(s2.players![1].landscape[1][6]).toStrictEqual(['P', 'F09', 'LB1W'])
    expect(s2.frame!.usableBuildings).toStrictEqual([])
    expect(control(s2, []).completion).not.toContain('WORK_CONTRACT')
    expect(control(s2, []).completion).toContain('COMMIT')
  })
})
