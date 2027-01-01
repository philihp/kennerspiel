import { chain, reduce } from 'ramda'
import { describe, expect, it } from '../../../testHelpers'
import { control } from '../../../control'
import { reducer } from '../../../reducer'
import { initialState } from '../../../state'
import { GameState, SettlementRound } from '../../../types'
import { neutralBuild } from '../robbins'
import { returnClergyIfPlaced } from '../returnClergyIfPlaced'
import { rotateRondel } from '../rotateRondel'
import { roundIncome } from '../roundIncome'
import { upkeepEvents, upkeepIncome } from '../flowEvents'

const start = (config: string, colors: string): GameState =>
  reduce((state: GameState, command: string) => reducer(state, command.split(' ')) as GameState, initialState, [
    `CONFIG ${config}`,
    `START 42 ${colors}`,
  ])

const flowOf = (config: string, colors: string) => control(start(config, colors), []).flow

describe('board/frame/flowEvents', () => {
  it('gives the events in the order of the upkeep', () => {
    expect(upkeepEvents([rotateRondel, returnClergyIfPlaced])).toStrictEqual(['wheel', 'clergy'])
    expect(upkeepEvents([returnClergyIfPlaced, neutralBuild(SettlementRound.A)])).toStrictEqual(['clergy', 'neutral'])
  })

  it('gives nothing for a frame with no upkeep', () => {
    expect(upkeepEvents(undefined)).toStrictEqual([])
    expect(upkeepIncome(undefined)).toBeUndefined()
  })

  it('gives the goods of the round income', () => {
    expect(upkeepIncome([rotateRondel, roundIncome({ grain: 1, clay: 1 })])).toStrictEqual({ grain: 1, clay: 1 })
  })

  it('shows no events for the current turn, and then the events of round 2', () => {
    const flow = flowOf('3 france long', 'R G B')
    expect(flow[0].events).toStrictEqual([])
    const second = flow.find(({ round }) => round === 2)
    expect(second?.events).toStrictEqual(['wheel', 'clergy'])
    expect(second?.income).toBeUndefined()
  })

  it('shows the priors before the bonus round', () => {
    const bonus = flowOf('3 france long', 'R G B').find((flower) => flower.bonus)
    expect(bonus?.events).toStrictEqual(['priors', 'wheel', 'clergy'])
  })

  it('shows the income of each round in the short game', () => {
    const incomes = chain(({ income }) => (income ? [income] : []), flowOf('3 france short', 'R G B'))
    expect(incomes.length).toBe(11)
    expect(incomes[0]).toStrictEqual({ grain: 1, clay: 1 })
    expect(incomes[10]).toStrictEqual({ ornament: 1, wood: 1 })
  })

  it('shows the die and the neutral builds in the robbins variant', () => {
    const events = chain((flower) => flower.events, flowOf('1 france long robbins', 'R'))
    expect(events.includes('roll')).toBe(true)
    expect(events.includes('neutral')).toBe(true)
    const solo = chain((flower) => flower.events, flowOf('1 france long', 'R'))
    expect(solo.includes('roll')).toBe(false)
  })
})
