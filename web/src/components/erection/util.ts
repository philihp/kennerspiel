import { costFood, parseResourceParam } from 'hathora-et-labora-game/dist/board/resource'
import { BuildingEnum } from 'hathora-et-labora-game/dist/types'
import { ascend, join, sort, identity, pipe, splitEvery, reduce } from 'ramda'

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
