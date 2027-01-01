import { reduce } from 'ramda'
import { describe, it, expect } from '../testHelpers'
import { completions, control } from '../control'
import { reducer } from '../reducer'
import { initialState } from '../state'
import { GameCommandEnum, GameState } from '../types'

const play = (commands: string[]): GameState =>
  reduce((state, command) => reducer(state, command.split(' '))!, initialState as GameState, commands)

const opening = play(['CONFIG 3 france long', 'START 42 R G B'])

// the same position, with SETTLE as a bonus action and enough goods to pay for it
const settling: GameState = {
  ...opening,
  frame: { ...opening.frame!, bonusActions: [GameCommandEnum.SETTLE] },
  players: opening.players!.map((player) => ({ ...player, wood: 5, sheep: 5, grain: 5, penny: 5 })),
}
const active = settling.players![settling.frame!.activePlayerIndex]
const [settlement] = active.settlements

describe('completions', () => {
  it("offers '' for a command that the reducer accepts", () => {
    expect(completions(opening, ['COMMIT'])).toStrictEqual([''])
  })

  it("does not offer '' for a SETTLE that is not allowed now", () => {
    const partial = ['SETTLE', settlement, '3', '1', 'ShShWoWo']
    expect(reducer(opening, partial)).toBeUndefined()
    expect(completions(opening, partial)).toStrictEqual([])
    expect(control(opening, partial).completion).toStrictEqual([])
  })

  it("does not offer '' for a BUILD that is not possible", () => {
    const partial = ['BUILD', 'G01', '9', '9']
    expect(completions(opening, partial)).toStrictEqual([])
  })

  it("does not offer '' for a command that the reducer cannot parse", () => {
    expect(() => reducer(opening, ['BUY_PLOT', '0', 'SWAMP'])).toThrow()
    expect(completions(opening, ['BUY_PLOT', '0', 'SWAMP'])).toStrictEqual([])
  })

  it('reads a coordinate pair in one token as a col and a row', () => {
    const [pair] = completions(settling, ['SETTLE', settlement])
    const payments = completions(settling, ['SETTLE', settlement, pair])
    expect(payments.length > 0).toBe(true)
    expect(payments).toStrictEqual(completions(settling, ['SETTLE', settlement, ...pair.split(' ')]))
  })

  it("follows offered tokens to a SETTLE that ends in '' and that the reducer accepts", () => {
    const [pair] = completions(settling, ['SETTLE', settlement])
    const [payment] = completions(settling, ['SETTLE', settlement, pair])
    const partial = ['SETTLE', settlement, pair, payment]
    expect(completions(settling, partial)).toStrictEqual([''])
    expect(reducer(settling, partial)).toBeDefined()
  })
})
