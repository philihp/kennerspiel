import {
  Lens,
  __,
  add,
  always,
  any,
  filter,
  flatten,
  isNil,
  lensPath,
  map,
  max,
  min,
  modify,
  pipe,
  set,
  subtract,
  unless,
  view,
} from 'ramda'
import { match } from 'ts-pattern'
import {
  Clergy,
  Cost,
  GameCommandConfigParams,
  GameState,
  PlayerColor,
  StateReducer,
  Tableau,
  TableauReducer,
} from '../types'

export const activeLens = (state?: GameState): Lens<GameState | undefined, Tableau> =>
  lensPath(['players', view(lensPath(['frame', 'activePlayerIndex']), state)])

const withPlayer =
  (lens: Lens<GameState | undefined, Tableau>) =>
  (func: (player: Tableau) => Tableau | undefined): StateReducer =>
  (state) => {
    if (state === undefined) return state
    const oldPlayer = view(lens, state)
    if (oldPlayer === undefined) return undefined
    const newPlayer = func(oldPlayer)
    if (newPlayer === oldPlayer) return state // dont create another state if nothing changes
    if (newPlayer === undefined) return undefined // dont just set the one player to undefined
    return set(lens, newPlayer, state)
  }

export const withActivePlayer =
  (func: (player: Tableau) => Tableau | undefined): StateReducer =>
  (state) =>
    withPlayer(activeLens(state))(func)(state)

export const indexLens = (playerIndex: number): Lens<GameState | undefined, Tableau> =>
  lensPath(['players', playerIndex])

export const withPlayerIndex =
  (playerIndex: number) =>
  (func: (player: Tableau) => Tableau | undefined): StateReducer =>
  (state) =>
    withPlayer(indexLens(playerIndex))(func)(state)

export const withEachPlayer =
  (func: (player: Tableau) => Tableau | undefined): StateReducer =>
  (state) => {
    if (state === undefined) return state
    let dirty = false
    const players = map((p) => {
      const q = func(p)
      if (p !== q) dirty = true
      return q
    }, state.players!)
    if (!dirty) return state
    if (any((p) => p === undefined, players)) return undefined
    return {
      ...state,
      players: players as Tableau[],
    }
  }

export const clergyForColor = (config?: GameCommandConfigParams) => {
  if ((config?.players === 3 || config?.players === 4) && config?.length === 'short') {
    return (color: PlayerColor): Clergy[] =>
      match(color)
        .with(PlayerColor.Red, () => [Clergy.LayBrother1R, Clergy.PriorR])
        .with(PlayerColor.Green, () => [Clergy.LayBrother1G, Clergy.PriorG])
        .with(PlayerColor.Blue, () => [Clergy.LayBrother1B, Clergy.PriorB])
        .with(PlayerColor.White, () => [Clergy.LayBrother1W, Clergy.PriorW])
        .exhaustive()
  }
  return (color: PlayerColor): Clergy[] =>
    match(color)
      .with(PlayerColor.Red, () => [Clergy.LayBrother1R, Clergy.LayBrother2R, Clergy.PriorR])
      .with(PlayerColor.Green, () => [Clergy.LayBrother1G, Clergy.LayBrother2G, Clergy.PriorG])
      .with(PlayerColor.Blue, () => [Clergy.LayBrother1B, Clergy.LayBrother2B, Clergy.PriorB])
      .with(PlayerColor.White, () => [Clergy.LayBrother1W, Clergy.LayBrother2W, Clergy.PriorW])
      .exhaustive()
}

export const isPrior = (clergy: Clergy | undefined): boolean =>
  !!(clergy && [Clergy.PriorR, Clergy.PriorG, Clergy.PriorB, Clergy.PriorW].includes(clergy))

export const isLayBrother = (clergy: Clergy | undefined): boolean => !!(clergy && !isPrior(clergy))

export const priors = (state: GameState | undefined): Clergy[] => {
  if (state === undefined) return []
  const a = map(({ color }) => color, state.players!)
  const b = map(clergyForColor(state.config), a)
  const c = flatten(b)
  const d = filter(isPrior, c)
  return d
}

export const payCost =
  (cost: Cost): TableauReducer =>
  (player) => {
    if (player === undefined) return undefined
    let dirty = false
    const newPlayer: Tableau = { ...player }
    const fields = Object.entries(cost)
    // TODO: do better
    for (let i = 0; i < fields.length; i++) {
      const [type, amount] = fields[i]
      if (amount) {
        dirty = true
        let newValue = (newPlayer[type as keyof Tableau] as number) - (amount ?? 0)

        if (newValue < 0) {
          if (type === 'straw') {
            newPlayer.grain += newValue
            newValue = 0
            if (newPlayer.grain < 0) return undefined
          } else if (type !== 'penny') {
            return undefined
          }
        }
        newPlayer[type as keyof Cost] = newValue
      }
    }
    if (!dirty) return player

    while (newPlayer.penny < 0 && newPlayer.nickel > 0) {
      newPlayer.penny += 5
      newPlayer.nickel -= 1
    }
    while (newPlayer.penny < 0 && newPlayer.whiskey > 0) {
      newPlayer.penny += 2
      newPlayer.whiskey -= 1
    }
    while (newPlayer.penny < 0 && newPlayer.wine > 0) {
      newPlayer.wine -= 1
      newPlayer.penny += 1
    }
    if (newPlayer.penny < 0) return undefined

    return newPlayer
  }

export const getCost =
  (cost: Cost): TableauReducer =>
  (player) =>
    player &&
    Object.entries(cost).reduce((player, [type, amount]) => {
      // TODO: write test to ensure this works with amount === undefined
      if (!amount) return player
      return {
        ...player,
        [type]: (player[type as keyof Tableau] as number) + amount,
      }
    }, player)

type Coinlike = 'nickel' | 'whiskey' | 'wine'

const debt = (player: Tableau): number => max(0, -player.penny)

const spend = (good: keyof Cost, count: number): ((player: Tableau) => Tableau) => modify(good, subtract(__, count))

const earn = (count: number): ((player: Tableau) => Tableau) => modify('penny', add(count))

// trades only as many of the good as the debt needs, the change comes back as pennies
const exchange =
  (good: Coinlike, worth: number) =>
  (player: Tableau): Tableau => {
    const count = min(player[good], Math.ceil(debt(player) / worth))
    return pipe(spend(good, count), earn(count * worth))(player)
  }

// wine gives no change, thus it pays only when it can pay all of the debt
const settleWithWine = (player: Tableau): Tableau =>
  player.wine >= debt(player) ? exchange('wine', 1)(player) : player

const solvent = (player: Tableau): boolean => player.penny >= 0

// Order from Player.subtractCoins of weblabora: pennies, nickels, wine, whiskey, and wine again
// for what the whiskey did not pay.
// https://github.com/philihp/weblabora/blob/737717fd59c1301da6584a6874a20420eba4e71e/src/main/java/com/philihp/weblabora/model/Player.java#L542
export const subtractCoins = (amount: number): TableauReducer =>
  unless(
    isNil,
    pipe(
      spend('penny', amount),
      exchange('nickel', 5),
      settleWithWine,
      exchange('whiskey', 2),
      settleWithWine,
      unless(solvent, always(undefined))
    )
  ) as TableauReducer

export const getWonder =
  (amount = 1) =>
  (player: Tableau | undefined): Tableau | undefined => {
    return (
      player && {
        ...player,
        wonders: player.wonders + amount,
      }
    )
  }
