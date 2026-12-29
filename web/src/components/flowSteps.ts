import { Cost, FlowEvent, Flower } from 'hathora-et-labora-game/dist/types'
import { groupWith, head, isEmpty, isNil, join, last, map, pipe, toPairs } from 'ramda'

export type FlowStep = {
  // what occurs before the turns of this step, such as "End of round 5"
  title?: string
  events: string[]
  introduced: Flower['introduced']
  turns: Flower[]
}

const GOODS: Partial<Record<keyof Cost, string>> = {
  grain: '🌾',
  sheep: '🐑',
  clay: '🧱',
  wood: '🪵',
  peat: '💩',
  stone: '🪨',
  nickel: 'nickel',
  meat: 'meat',
  book: 'book',
  ceramic: 'ceramic',
  ornament: 'ornament',
}

const EVENT_TEXT: Record<FlowEvent, string> = {
  wheel: 'The production wheel turns',
  roll: 'A die moves one wheel token to zero',
  clergy: 'Players with no clergy left get them back',
  priors: 'All priors come back',
  settlements: 'New settlements for each player',
  neutral: 'The neutral player gets a random building',
}

export const incomeText = (income: Cost): string =>
  `Each player gets ${pipe(
    (cost: Cost) => toPairs(cost) as [keyof Cost, number][],
    map(([good, amount]) => `${amount} ${GOODS[good] ?? good}`),
    join(' and ')
  )(income)}`

const isQuiet = (flower: Flower): boolean =>
  isEmpty(flower.events) && isEmpty(flower.introduced) && isNil(flower.income)

const stepTitle = (before: Flower): string => {
  if (before.settle) return 'After the settlement phase'
  if (before.bonus) return 'End of the bonus round'
  return `End of round ${before.round}`
}

const stepEvents = ({ income, events }: Flower): string[] => [
  ...(income ? [incomeText(income)] : []),
  ...map((event) => EVENT_TEXT[event], events),
]

// Put the turns in steps. A new step starts where something occurs automatically
// between two turns, and the title of the step tells when that is.
export const flowSteps = (flow: Flower[]): FlowStep[] => {
  const groups = groupWith((_, next) => isQuiet(next), flow)
  return groups.map((turns, i) => {
    const first = head(turns)!
    const before = i === 0 ? undefined : last(groups[i - 1])
    return {
      title: before && stepTitle(before),
      events: stepEvents(first),
      introduced: first.introduced,
      turns,
    }
  })
}
