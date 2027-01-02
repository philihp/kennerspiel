import { match } from 'ts-pattern'
import {
  any,
  curry,
  keys,
  join,
  lift,
  map,
  pipe,
  range,
  reduce,
  repeat,
  addIndex,
  min,
  add,
  reverse,
  zipWith,
  zip,
  uniq,
  comparator,
  sort,
  when,
  pathSatisfies,
  equals,
  always,
  isNil,
  gte,
  __,
  allPass,
  chain,
  filter,
  isEmpty,
  maxBy,
  minBy,
  sortBy,
  sum,
  without,
} from 'ramda'
import { Cost, ResourceEnum, SettlementCost, StateReducer, Tableau } from '../types'
import { getCost, withEachPlayer } from './player'

export const basicResources = [
  ResourceEnum.Peat,
  ResourceEnum.Sheep,
  ResourceEnum.Wood,
  ResourceEnum.Clay,
  ResourceEnum.Penny,
  ResourceEnum.Grain,
]

export const allResource: [key: keyof Cost, token: string][] = [
  ['peat', ResourceEnum.Peat],
  ['penny', ResourceEnum.Penny],
  ['grain', ResourceEnum.Grain],
  ['clay', ResourceEnum.Clay],
  ['wood', ResourceEnum.Wood],
  ['sheep', ResourceEnum.Sheep],
  ['stone', ResourceEnum.Stone],
  ['flour', ResourceEnum.Flour],
  ['grape', ResourceEnum.Grape],
  ['nickel', ResourceEnum.Nickel],
  ['malt', ResourceEnum.Malt],
  ['coal', ResourceEnum.Coal],
  ['book', ResourceEnum.Book],
  ['ceramic', ResourceEnum.Ceramic],
  ['whiskey', ResourceEnum.Whiskey],
  ['straw', ResourceEnum.Straw],
  ['meat', ResourceEnum.Meat],
  ['ornament', ResourceEnum.Ornament],
  ['bread', ResourceEnum.Bread],
  ['wine', ResourceEnum.Wine],
  ['beer', ResourceEnum.Beer],
  ['reliquary', ResourceEnum.Reliquary],
]

export const combinations = (maxLength: number, tokens: string[], prefix = [] as string[]): string[] => {
  if (prefix.length >= maxLength) {
    if (prefix.length === 0) return []
    return [join('', prefix)]
  }
  return addIndex(reduce<string, string[]>)(
    (accum: string[], item: string, ndx: number): string[] => {
      accum.push(...combinations(maxLength, tokens.slice(ndx + 1), [...prefix, item]))
      return accum
    },
    [] as string[],
    tokens
  )
}

function* resourceSlicer(s: string): Generator<ResourceEnum> {
  for (let i = 0; i + 1 < s.length; i += 2) {
    yield s.slice(i, i + 2) as ResourceEnum
  }
}

const addRes = (resource: keyof Cost, cost: Cost) => () => {
  cost[resource] = 1 + (cost[resource] ?? 0)
}

export const parseResourceParam: (p?: string) => Cost = (p) => {
  const cost: Cost = {}
  if (p === undefined) return cost
  for (const r of resourceSlicer(p)) {
    match<ResourceEnum | 'Po' | 'Ho', void>(r)
      .with(ResourceEnum.Wood, addRes('wood', cost))
      .with(ResourceEnum.Whiskey, addRes('whiskey', cost))
      .with(ResourceEnum.Grain, addRes('grain', cost))
      .with(ResourceEnum.Straw, addRes('straw', cost))
      .with(ResourceEnum.Sheep, addRes('sheep', cost))
      .with(ResourceEnum.Meat, addRes('meat', cost))
      .with(ResourceEnum.Clay, addRes('clay', cost))
      .with('Po', addRes('ceramic', cost))
      .with(ResourceEnum.Ceramic, addRes('ceramic', cost))
      .with(ResourceEnum.Peat, addRes('peat', cost))
      .with(ResourceEnum.Coal, addRes('coal', cost))
      .with(ResourceEnum.Penny, addRes('penny', cost))
      .with(ResourceEnum.Book, addRes('book', cost))
      .with(ResourceEnum.Stone, addRes('stone', cost))
      .with(ResourceEnum.Ornament, addRes('ornament', cost))
      .with(ResourceEnum.Flour, addRes('flour', cost))
      .with(ResourceEnum.Bread, addRes('bread', cost))
      .with(ResourceEnum.Grape, addRes('grape', cost))
      .with(ResourceEnum.Wine, addRes('wine', cost))
      .with(ResourceEnum.Nickel, addRes('nickel', cost))
      .with(ResourceEnum.Reliquary, addRes('reliquary', cost))
      .with('Ho', addRes('malt', cost))
      .with(ResourceEnum.Malt, addRes('malt', cost))
      .with(ResourceEnum.Beer, addRes('beer', cost))
      .with(ResourceEnum.BonusPoint, () => {})
      .with(ResourceEnum.Joker, () => {})
      .otherwise(() => {})
  }
  return cost
}

export const stringRepeater = curry((repeated: string, count: number): string =>
  pipe(repeat(repeated), join(''))(count)
)

export const resourceArray = (resource: ResourceEnum, maxAmount = Infinity) =>
  pipe(
    //
    min(maxAmount),
    add(1),
    range(0),
    reverse<number>,
    map<number, string>(stringRepeater(resource))
  )

// would have been nice if zip took > 2 arrays
export const zip3 = (arrA: string[], arrB: string[], arrC: string[]): string[] =>
  zipWith<[string, string], string, string>(([a, b], c) => a + b + c)(zip(arrA, arrB), arrC)

type Tracer = [resources: string, amount: number]

const amountCostOptions =
  (outputs: string[], token: string, foodValue: number, totalCount: number) =>
  (incompletes: Tracer[]): Tracer[] =>
    reduce(
      (accum, prevTrace) => {
        const [prevPrefix, prevFood] = prevTrace
        map(
          (numSheep) => {
            const nextFood = prevFood - numSheep * foodValue
            const nextPrefix = `${prevPrefix}${stringRepeater(token, numSheep)}`
            if (nextFood <= 0) {
              outputs.push(nextPrefix)
            } else {
              accum.push([nextPrefix, nextFood])
            }
          },
          range(0, Math.min(totalCount, Math.ceil(prevFood / foodValue)) + 1)
        )
        return accum
      },
      [] as Tracer[],
      incompletes
    )

const rewardOptions =
  (outputs: string[], token: string, points: number, pointsNext: number) =>
  (incompletes: Tracer[]): Tracer[] =>
    reduce(
      (accum, prevTrace) => {
        const [prevPrefix, prevFood] = prevTrace
        map(
          (numSheep) => {
            const nextFood = prevFood - numSheep * points
            const nextPrefix = `${prevPrefix}${stringRepeater(token, numSheep)}`
            if (nextFood >= 0) {
              outputs.push(nextPrefix)
            }
            if (nextFood >= pointsNext) {
              accum.push([nextPrefix, nextFood])
            }
          },
          reverse(range(0, 1 + Math.floor(prevFood / points)))
        )
        return accum
      },
      [] as Tracer[],
      incompletes
    )

// A good that can pay for an amount of food, energy, coins or points, and what one of it is worth
export type Coin = [key: keyof Cost, token: ResourceEnum, value: number]

// The order of each list is the order of preference. The first payments in a list use the goods at the top.
export const foodCoins: Coin[] = [
  // first try eating the big stuff, which is most likely food
  ['meat', ResourceEnum.Meat, 5],
  ['beer', ResourceEnum.Beer, 5],
  ['bread', ResourceEnum.Bread, 3],
  ['sheep', ResourceEnum.Sheep, 2],
  // try eating small food, raw stuff first
  ['grain', ResourceEnum.Grain, 1],
  ['flour', ResourceEnum.Flour, 1],
  ['malt', ResourceEnum.Malt, 1],
  ['grape', ResourceEnum.Grape, 1],
  // then try eating money, which they might be saving for land
  ['nickel', ResourceEnum.Nickel, 5],
  ['penny', ResourceEnum.Penny, 1],
  // then try eating wine/whiskey, which has more utility than money
  ['wine', ResourceEnum.Wine, 1],
  ['whiskey', ResourceEnum.Whiskey, 2],
]

export const energyCoins: Coin[] = [
  // first try burning the big stuff, which is most likely energy
  ['coal', ResourceEnum.Coal, 3],
  ['peat', ResourceEnum.Peat, 2],
  ['wood', ResourceEnum.Wood, 1],
  ['straw', ResourceEnum.Straw, 0.5],
]

export const moneyCoins: Coin[] = [
  ['nickel', ResourceEnum.Nickel, 5],
  ['penny', ResourceEnum.Penny, 1],
  ['whiskey', ResourceEnum.Whiskey, 2],
  ['wine', ResourceEnum.Wine, 1],
]

export const pointCoins: Coin[] = [
  ['reliquary', ResourceEnum.Reliquary, 8],
  ['ornament', ResourceEnum.Ornament, 4],
  ['ceramic', ResourceEnum.Ceramic, 3],
  ['book', ResourceEnum.Book, 2],
  ['nickel', ResourceEnum.Nickel, 2],
  ['whiskey', ResourceEnum.Whiskey, 1],
  ['wine', ResourceEnum.Wine, 1],
]

// When there are more ways to pay than this, the payment lists give a sample of the ways, not all of them.
// With many different goods there can be more than 100,000 ways, which takes seconds to list.
export const PAYMENT_OPTIONS_LIMIT = 100

const owned = (player: Cost) => (key: keyof Cost) => player[key] ?? 0

const worth = (coins: Coin[]) => (cost: Cost) => sum(map(([key, , value]) => value * owned(cost)(key), coins))

const costString = (coins: Coin[]) => (cost: Cost) =>
  join(
    '',
    map(([key, token]) => stringRepeater(token, owned(cost)(key)), coins)
  )

// Every way to pay, where the last good of each way is the one that pays the amount in full
const allCostOptions = (coins: Coin[]) => (amount: number, player: Cost) => {
  const output: string[] = []
  reduce(
    (traces: Tracer[], [key, token, value]: Coin) =>
      amountCostOptions(output, token, value, owned(player)(key))(traces),
    [['', amount]],
    coins
  )
  return output
}

// How many ways allCostOptions gives, found without listing them
export const countCostOptions = (coins: Coin[]) => (amount: number, player: Cost) => {
  const memo = new Map<string, number>()
  const count = (index: number, remaining: number): number => {
    if (index >= coins.length) return 0
    const memoKey = `${index}:${remaining}`
    const known = memo.get(memoKey)
    if (known !== undefined) return known
    const [key, , value] = coins[index]
    const result = sum(
      map(
        (n) => (remaining - n * value <= 0 ? 1 : count(index + 1, remaining - n * value)),
        range(0, Math.min(owned(player)(key), Math.ceil(remaining / value)) + 1)
      )
    )
    memo.set(memoKey, result)
    return result
  }
  return count(0, amount)
}

const addCoin = (key: keyof Cost, n: number) => (cost: Cost) => ({ ...cost, [key]: owned(cost)(key) + n })

// Give back the goods that the payment does not need, the ones with the largest value first
const trimPayment = (coins: Coin[], amount: number) => (paid: Cost) =>
  reduce(
    (cost: Cost, [key, , value]: Coin) =>
      addCoin(key, -Math.min(owned(cost)(key), Math.floor((worth(coins)(cost) - amount) / value)))(cost),
    paid,
    sortBy(([, , value]) => -value, coins)
  )

// Add goods until the payment is enough: the smallest good that pays the rest in full, else the largest good
const topUpPayment =
  (coins: Coin[], amount: number, player: Cost) =>
  (paid: Cost): Cost => {
    const remaining = amount - worth(coins)(paid)
    if (remaining <= 0) return paid
    const left = filter(([key]) => owned(player)(key) > owned(paid)(key), coins)
    const enough = filter(([, , value]) => value >= remaining, left)
    const [key] = isEmpty(enough)
      ? reduce(
          maxBy(([, , value]: Coin) => value),
          left[0],
          left
        )
      : reduce(
          minBy(([, , value]: Coin) => value),
          enough[0],
          enough
        )
    return topUpPayment(coins, amount, player)(addCoin(key, 1)(paid))
  }

// One way to pay: in the order of the coins, take each good while it does not pay too much, then add and trim
const greedyPayment = (coins: Coin[], amount: number, player: Cost): Cost | undefined => {
  if (worth(coins)(player) < amount) return undefined
  const paid = reduce(
    (cost: Cost, [key, , value]: Coin) =>
      addCoin(key, Math.min(owned(player)(key), Math.floor((amount - worth(coins)(cost)) / value)))(cost),
    {} as Cost,
    coins
  )
  return trimPayment(coins, amount)(topUpPayment(coins, amount, player)(paid))
}

// A short list of different ways to pay: the usual way, then for each good, a way that uses it
// first, and a way that does not use it. Each way pays at least the amount with goods the player has.
export const sampleCostOptions = (coins: Coin[]) => (amount: number, player: Cost) => {
  const held = filter(([key]) => owned(player)(key) > 0, coins)
  const orders: [order: Coin[], goods: Cost][] = [
    [coins, player],
    ...map((coin: Coin): [Coin[], Cost] => [[coin, ...without([coin], coins)], player], held),
    ...map(([key]: Coin): [Coin[], Cost] => [coins, { ...player, [key]: 0 }], held),
  ]
  return uniq(
    chain(([order, goods]) => {
      const paid = greedyPayment(order, amount, goods)
      return paid === undefined ? [] : [costString(coins)(paid)]
    }, orders)
  )
}

const costOptions = (coins: Coin[]) =>
  curry((amount: number, player: Cost): string[] =>
    countCostOptions(coins)(amount, player) <= PAYMENT_OPTIONS_LIMIT
      ? allCostOptions(coins)(amount, player)
      : sampleCostOptions(coins)(amount, player)
  )

export const foodCostOptions = costOptions(foodCoins)

export const energyCostOptions = costOptions(energyCoins)

export const coinCostOptions = costOptions(moneyCoins)

export const pointCostOptions = costOptions(pointCoins)

export const concatStr = (a: string, b: string): string => `${a}${b}`

// Food and energy together. When there are too many ways to list, each food way goes with the usual
// energy way, and each energy way goes with the usual food way.
export const settlementCostOptions = curry(({ food, energy }: SettlementCost, player: Cost): string[] => {
  if (
    countCostOptions(foodCoins)(food, player) * countCostOptions(energyCoins)(energy, player) <=
    PAYMENT_OPTIONS_LIMIT
  )
    return lift(concatStr)(allCostOptions(foodCoins)(food, player), allCostOptions(energyCoins)(energy, player))
  const foods = sampleCostOptions(foodCoins)(food, player)
  const energies = sampleCostOptions(energyCoins)(energy, player)
  if (isEmpty(foods) || isEmpty(energies)) return []
  return uniq([...map((f) => concatStr(f, energies[0]), foods), ...map((e) => concatStr(foods[0], e), energies)])
})

export const differentGoods = (cost: Cost) => Object.keys(cost).filter((k) => cost[k as keyof Cost] !== 0).length

export const totalGoods = (cost: Cost) => Object.keys(cost).reduce((sum, k) => sum + (cost[k as keyof Cost] ?? 0), 0)

export const multiplyGoods = (by: number) => (cost: Cost) =>
  Object.keys(cost).reduce(
    (cost, k) => {
      const c = cost[k as keyof Cost]
      if (c !== undefined) {
        cost[k as keyof Cost] = c * by
      }
      return cost
    },
    { ...cost }
  )

export const maskGoods =
  (goods: (keyof Cost)[]) =>
  (cost: Cost): Cost =>
    goods.reduce((outCost, key) => {
      if (cost[key]) outCost[key] = cost[key]
      return outCost
    }, {} as Cost)

export const costMoney = ({ penny = 0, nickel = 0, wine = 0, whiskey = 0 }): number =>
  penny + 5 * nickel + wine + 2 * whiskey

export const costEnergy = ({ coal = 0, peat = 0, wood = 0, straw = 0 }) => coal * 3 + peat * 2 + wood + straw * 0.5

export const costFood = ({
  penny = 0,
  grain = 0,
  sheep = 0,
  flour = 0,
  grape = 0,
  nickel = 0,
  malt = 0,
  whiskey = 0,
  meat = 0,
  bread = 0,
  wine = 0,
  beer = 0,
}) =>
  grain +
  2 * sheep +
  flour +
  grape +
  malt +
  5 * meat +
  3 * bread +
  5 * beer +
  costMoney({ penny, nickel, wine, whiskey })

export const costPoints = ({ nickel = 0, whiskey = 0, ceramic = 0, book = 0, reliquary = 0, ornament = 0, wine = 0 }) =>
  2 * nickel + 1 * whiskey + 3 * ceramic + 2 * book + 8 * reliquary + 4 * ornament + 1 * wine

// Optimal cash score given that the player can still convert wine/whiskey to pennies and 5 pennies to a
// nickel. Each nickel formed is +2, each wine/whiskey consumed costs -1. Net diff per 5-penny pool is at
// most +2, so it is never useful to spend 5 or more of either wine or whiskey on a single tableau — bound
// the search at 4 of each.
const optimalCashPoints = ({ penny = 0, nickel = 0, wine = 0, whiskey = 0 }) => {
  const score = (h: number, w: number) =>
    2 * (nickel + Math.floor((penny + w + 2 * h) / 5)) + (wine - w) + (whiskey - h)
  return Math.max(...lift(score)(range(0, Math.min(4, whiskey) + 1), range(0, Math.min(4, wine) + 1)))
}

export const goodsPoints = ({
  penny = 0,
  nickel = 0,
  whiskey = 0,
  wine = 0,
  ceramic = 0,
  book = 0,
  reliquary = 0,
  ornament = 0,
}) => optimalCashPoints({ penny, nickel, wine, whiskey }) + 3 * ceramic + 2 * book + 8 * reliquary + 4 * ornament

export const settlementCost = (cost: Cost): SettlementCost => ({
  food: costFood(cost),
  energy: costEnergy(cost),
})

export const canAfford =
  (cost: Cost) =>
  (player: Tableau): Tableau | undefined =>
    any<keyof Cost>(
      //
      (key) => player[key] < (cost[key] ?? 0),
      keys(cost)
    )
      ? undefined
      : player

const byPoints = comparator<string>(
  (a: string, b: string) => costPoints(parseResourceParam(a)) > costPoints(parseResourceParam(b))
)

export const rewardCostOptions = curry((totalPoints: number): string[] => {
  // this one is different because we want our output to be <= points, and cannot
  // give the player money or whiskey/wine, but also there's an infinite amount of
  // each thing they can get, so that's nice
  const output: string[] = []
  // pointsNext is the minimum cost of any later stage. Books cost 2 and are
  // always last, so any leftover of >= 2 must be carried forward — otherwise
  // combinations like RqOrBo (14) or OrBo (6) get pruned before Books get a chance.
  pipe(
    rewardOptions(output, ResourceEnum.Reliquary, 8, 2),
    rewardOptions(output, ResourceEnum.Ornament, 4, 2),
    rewardOptions(output, ResourceEnum.Ceramic, 3, 2),
    rewardOptions(output, ResourceEnum.Book, 2, Infinity)
  )([['', totalPoints]])
  return uniq(sort(byPoints, output))
})

export const shortGameBonusProduction = (cost: Cost): StateReducer =>
  pipe(
    when(isNil, always(undefined)),
    when(
      allPass([
        //
        pathSatisfies(equals('short'), ['config', 'length']),
        pathSatisfies(gte(__, 3), ['config', 'players']),
      ]),
      withEachPlayer(getCost(cost))
    )
  )
