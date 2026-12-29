import { map, reduce, split } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { control } from '../control'
import { GameState } from '../types'

// https://github.com/philihp/kennerspiel/issues/1743
// The issue does not give CONFIG and START. Any seed that puts red first replays the log.
const moves: string[][] = map(split(' '), [
  'CONFIG 2 france long',
  'START 2 R W',
  'USE LR1',
  'COMMIT',
  'FELL_TREES 2 0 Jo',
  'COMMIT',
  'FELL_TREES 1 0 COMMIT',
  'COMMIT',
  'BUILD G02 3 1',
  'COMMIT',
  'USE LW1',
  'COMMIT',
  'CUT_PEAT 0 0',
  'COMMIT',
  'BUILD G07 0 0',
  'USE G07 PtPtPtPt',
  'COMMIT',
  'USE LR3',
  'COMMIT',
  'BUILD F05 1 0',
  'USE F05',
  'COMMIT',
  'FELL_TREES 2 0 COMMIT',
  'COMMIT',
  'CUT_PEAT 0 0 COMMIT',
  'COMMIT',
  'USE LR2 Gn',
  'BUY_DISTRICT 2 HILLS',
  'COMMIT',
  'BUY_DISTRICT 3 HILLS',
  'BUILD F04 3 3',
  'USE F04 GnGnGnGnGnGn',
  'COMMIT',
  'WORK_CONTRACT LW2 Pn',
  'USE LW2 Sh',
  'COMMIT',
  'BUILD G12 0 0',
  'COMMIT',
  'FELL_TREES 1 1 COMMIT',
  'COMMIT',
  'CUT_PEAT 0 1 COMMIT',
  'COMMIT',
  'USE LR1',
  'COMMIT',
  'SETTLE SR2 3 2 ShFlCo',
  'COMMIT',
  'SETTLE SW1 2 0 ShPt',
  'COMMIT',
  'FELL_TREES 2 2 Jo',
  'COMMIT',
  'BUILD G19 2 0',
  'USE G19 ShShShShShShSwSwSwSwSwSw',
  'COMMIT',
  'BUILD G18 3 0',
  'USE G18',
  'COMMIT',
  'USE F05',
  'COMMIT',
  'USE LW2 Sh',
  'COMMIT',
  'USE LR3',
  'BUY_PLOT 1 MOUNTAIN',
  'COMMIT',
  'WORK_CONTRACT G12 Pn',
  'WITH_LAYBROTHER',
  'USE G12 MtMtCoCo',
  'COMMIT',
  'BUILD F08 2 2',
  'COMMIT',
  'USE LW1',
  'WITH_PRIOR',
  'USE LW3',
  'COMMIT',
  'BUY_PLOT -1 MOUNTAIN',
  'USE LW2 Sh',
  'WITH_PRIOR',
  'COMMIT',
  'WITH_PRIOR',
  'COMMIT',
  'CUT_PEAT 0 2',
  'COMMIT',
  'USE LR2 Gn',
  'COMMIT',
  'WORK_CONTRACT G18 Pn',
  'WITH_LAYBROTHER',
  'USE G18 ClClClSnCoWo',
  'COMMIT',
  'BUILD F14 5 0',
  'WITH_PRIOR',
  'USE F14 Jo',
  'COMMIT',
  'USE LW2 Sh',
  'COMMIT',
  'WORK_CONTRACT G07 Pn',
  'WITH_LAYBROTHER',
  'COMMIT',
  'FELL_TREES 2 3',
  'COMMIT',
  'USE F04 GnGnGnGnGnGnGn',
  'COMMIT',
  'BUILD F17 4 2',
  'USE F17 PnPnBo',
  'COMMIT',
])

describe('game from issue 1743', () => {
  const state = reduce<string[], GameState>((accum, move) => reducer(accum, move)!, initialState, moves)

  it('ends on a normal action of white, not on a settlement', () => {
    expect(state.players![state.frame!.activePlayerIndex].color).toBe('W')
    expect(state.frame!.mainActionUsed).toBe(false)
    expect(state.frame!.bonusActions).toStrictEqual([])
  })
  it('does not offer SETTLE', () => {
    expect(control(state, []).completion).not.toContain('SETTLE')
  })
  it('does not complete a SETTLE command at any depth', () => {
    expect(control(state, ['SETTLE']).completion).toStrictEqual([])
    expect(control(state, ['SETTLE', 'SW2']).completion).toStrictEqual([])
    expect(control(state, ['SETTLE', 'SW2', '5', '-1']).completion).toStrictEqual([])
    expect(control(state, ['SETTLE', 'SW2', '5', '-1', 'ShShPtPt']).completion).toStrictEqual([])
  })
  it('rejects a SETTLE command', () => {
    expect(reducer(state, ['SETTLE', 'SW2', '5', '-1', 'ShShPtPt'])).toBeUndefined()
  })
})
