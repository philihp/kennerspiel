import { always, curry, filter, includes, map, pipe, splitEvery, union, unnest } from 'ramda'
import { P, match } from 'ts-pattern'
import { withRondel } from '../board/rondel'
import { GameState, ResourceEnum, Rondel, RondelToken, StateReducer } from '../types'
import { clayMound } from './clayMound'
import { farmyard } from './farmyard'

// The French promo card "Loamy Landscape": switch the position of any two tokens on the
// rondel, then take sheep, grain, or clay.
//
//   USE <building> ClWo Sh   switch the clay and wood tokens, then take sheep
//   USE <building> ClWo JoSh same, but take the sheep with the joker
//   USE <building> Sh        take sheep, do not switch tokens
//
// One parameter alone is always the good. Thus "JoSh" takes sheep with the joker, and
// "JoSh Sh" switches the joker and sheep tokens, then takes sheep.

const TOKENS: [string, RondelToken][] = [
  [ResourceEnum.Clay, 'clay'],
  [ResourceEnum.Grain, 'grain'],
  [ResourceEnum.Grape, 'grape'],
  [ResourceEnum.Joker, 'joker'],
  [ResourceEnum.Peat, 'peat'],
  [ResourceEnum.Penny, 'coin'],
  [ResourceEnum.Sheep, 'sheep'],
  [ResourceEnum.Stone, 'stone'],
  [ResourceEnum.Wood, 'wood'],
]

const tokenOf = (code: string): RondelToken | undefined => new Map(TOKENS).get(code)

const switchTokens =
  (pair: string) =>
  (rondel: Rondel): Rondel | undefined => {
    const [a, b, ...rest] = map(tokenOf, splitEvery(2, pair))
    if (a === undefined || b === undefined || a === b || rest.length > 0) return undefined
    if (rondel[a] === undefined || rondel[b] === undefined) return undefined
    return { ...rondel, [a]: rondel[b], [b]: rondel[a] }
  }

const takeGood = (param: string): StateReducer =>
  match<string, StateReducer>(param)
    .with('Sh', 'JoSh', 'ShJo', 'Gn', 'JoGn', 'GnJo', farmyard)
    .with('Cl', 'JoCl', 'ClJo', clayMound)
    .otherwise(always(always(undefined)))

export const loamyLandscape = (...params: string[]): StateReducer =>
  match<string[], StateReducer>(params)
    .with([P.string], ([good]) => takeGood(good))
    .with([P.string, P.string], ([pair, good]) =>
      pipe(
        //
        withRondel(switchTokens(pair)),
        takeGood(good)
      )
    )
    .otherwise(always(always(undefined)))

const goodOptions = ({ sheep, grain, clay, joker }: Rondel): string[] => [
  ...(sheep !== undefined ? ['Sh'] : []),
  ...(grain !== undefined ? ['Gn'] : []),
  ...(clay !== undefined ? ['Cl'] : []),
  ...(joker !== undefined ? ['JoSh', 'JoGn', 'JoCl'] : []),
]

// each pair one time. Tokens on the same position are left out, because the switch changes nothing
const pairOptions = (rondel: Rondel): string[] => {
  const present = filter(([, token]) => rondel[token] !== undefined, TOKENS)
  return unnest(
    present.map(([a, tokenA], i) =>
      present
        .slice(i + 1)
        .filter(([, tokenB]) => rondel[tokenA] !== rondel[tokenB])
        .map(([b]) => `${a}${b}`)
    )
  )
}

export const complete = curry((partial: string[], { rondel }: GameState): string[] => {
  const goods = goodOptions(rondel!)
  const pairs = pairOptions(rondel!)
  return match<string[], string[]>(partial)
    .with([], () => union(pairs, goods))
    .with([P._], ([first]) => [...(includes(first, goods) ? [''] : []), ...(includes(first, pairs) ? goods : [])])
    .with([P._, P._], ([pair, good]) => (includes(pair, pairs) && includes(good, goods) ? [''] : []))
    .otherwise(always([]))
})
