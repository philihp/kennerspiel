import { always, chain, curry, join, pipe, range, reduce, take, uniq, view, without } from 'ramda'
import { P, match } from 'ts-pattern'
import { activeLens, getWonder, payCost, withActivePlayer } from '../board/player'
import { allResource, combinations, differentGoods, parseResourceParam, PAYMENT_OPTIONS_LIMIT } from '../board/resource'
import { removeWonder } from '../board/state'
import { Cost, GameState, Tableau } from '../types'

const check13DifferentGoods =
  (input: Cost) =>
  (player: Tableau | undefined): Tableau | undefined => {
    const count = differentGoods(input)
    if (count !== 13) return undefined
    return player
  }

export const chamberOfWonders =
  (param = '') =>
  (state?: GameState): GameState | undefined => {
    const inputs = parseResourceParam(param)
    return pipe(
      withActivePlayer(
        pipe(
          //
          check13DifferentGoods(inputs),
          payCost(inputs),
          getWonder()
        )
      ),
      removeWonder
    )(state)
  }

const WONDER_GOODS = 13

// How many ways there are to choose k of n goods
const choose = (n: number, k: number): number =>
  k < 0 || k > n ? 0 : reduce((ways, i: number) => (ways * (n - i)) / (i + 1), 1, range(0, k))

// The first 13 goods in the order of allResource, which has the goods of less value first
const firstGoods = (tokens: string[]): string[] =>
  tokens.length < WONDER_GOODS ? [] : [join('', take(WONDER_GOODS, tokens))]

// With all 22 goods there are 497,420 ways to choose 13. When there are too many, give the ways that keep the
// goods of most value, and for each good, a way without it. A screen can still check any other choice with the engine.
const wonderOptions = (tokens: string[]): string[] =>
  choose(tokens.length, WONDER_GOODS) <= PAYMENT_OPTIONS_LIMIT
    ? combinations(WONDER_GOODS, tokens)
    : uniq([...firstGoods(tokens), ...chain((token) => firstGoods(without([token], tokens)), tokens)])

export const complete = curry((partial: string[], state: GameState): string[] =>
  match<string[], string[]>(partial)
    .with([], () => {
      const player = view(activeLens(state), state)
      return [...wonderOptions(chain(([key, token]) => (player[key] ? [token] : []), allResource)), '']
    })
    .with([P._], always(['']))
    .otherwise(always([]))
)
