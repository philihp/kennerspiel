import { describe as d, it as test, expect } from '../../testHelpers'
import { Flower, PlayerColor } from '@kennerspiel/ora/dist/types'
import { flowSteps, incomeText } from '../flowSteps'

const turn = (fields: Partial<Flower> = {}): Flower => ({
  round: 5,
  player: PlayerColor.Red,
  settle: false,
  bonus: false,
  introduced: [],
  events: [],
  ...fields,
})

d('components/flowSteps', () => {
  test('is empty for an empty flow', () => {
    expect(flowSteps([])).toStrictEqual([])
  })

  test('keeps the turns of one round in one step with no title', () => {
    const flow = [turn(), turn({ player: PlayerColor.Green })]
    expect(flowSteps(flow)).toStrictEqual([{ title: undefined, events: [], introduced: [], turns: flow }])
  })

  test('starts a step where something occurs, and names the round before', () => {
    const steps = flowSteps([turn(), turn({ round: 6, events: ['wheel', 'clergy'], income: { grain: 1, clay: 1 } })])
    expect(steps.length).toBe(2)
    expect(steps[1].title).toBe('End of round 5')
    expect(steps[1].events).toStrictEqual([
      'Each player gets 1 🌾 and 1 🧱',
      'The production wheel turns',
      'Players with no clergy left get them back',
    ])
  })

  test('names the settlement phase and the bonus round', () => {
    const titles = flowSteps([
      turn({ settle: true }),
      turn({ bonus: true, events: ['priors'] }),
      turn({ events: ['wheel'] }),
    ]).map(({ title }) => title)
    expect(titles).toStrictEqual([undefined, 'After the settlement phase', 'End of the bonus round'])
  })

  test('accepts the flow of an older engine, which gives no events', () => {
    const old = { ...turn({ round: 6, introduced: ['grape'] }), events: undefined } as unknown as Flower
    expect(flowSteps([turn(), old]).map(({ title, events }) => ({ title, events }))).toStrictEqual([
      { title: undefined, events: [] },
      { title: 'End of round 5', events: [] },
    ])
  })

  test('uses the name of a good that has no symbol', () => {
    expect(incomeText({ stone: 1, nickel: 1 })).toBe('Each player gets 1 🪨 and 1 nickel')
  })
})
