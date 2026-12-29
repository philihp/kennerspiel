import { costFood, parseResourceParam } from 'hathora-et-labora-game/dist/board/resource'
import { BuildingEnum } from 'hathora-et-labora-game/dist/types'
import { ascend, join, sort, identity, min, pipe, splitEvery, reduce } from 'ramda'

export const partiallyUsed = (buildingIs: BuildingEnum[], partial: string[] = []): boolean => {
  return partial?.[0] === 'USE' && buildingIs.includes(partial?.[1] as BuildingEnum) && partial.length === 2
}

export const normalize = (inv: string) => join('', sort(ascend(identity), splitEvery(2, inv)))

export const genDenormalize = reduce(
  (accum: Record<string, string>, key: string) => ({
    ...accum,
    [normalize(key)]: key,
  }),
  {} as Record<string, string>
)

// Food value of the selected goods. This uses the rule of the engine, so the UI and the engine agree.
export const foodValue: (param: string) => number = pipe(parseResourceParam, costFood)

const INN_COINS_FOR_WINE = 6
const INN_MAX_FOOD = 7

// The Inn sells one wine for 6 coins, and a maximum of 7 food for 1 coin each. More wine counts as food.
export const innCoins = (param: string): number => {
  const wineSold = min(1, parseResourceParam(param).wine ?? 0)
  return INN_COINS_FOR_WINE * wineSold + min(INN_MAX_FOOD, foodValue(param) - wineSold)
}
