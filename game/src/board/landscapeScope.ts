import { always, filter, findIndex, head, includes, range } from 'ramda'
import { match } from 'ts-pattern'
import { BuildingEnum, GameCommandEnum, GameState, LandscapeScope, Tableau } from '../types'
import { allBuiltBuildings } from './landscape'

// Each building that takes "col row" parameters in USE says whose landscape
// they are on. A building that is not in this list takes no coordinates.
export const landscapeScope = (building: string): LandscapeScope | undefined =>
  match(building)
    // fell a tree on your own land, then build on your own land
    .with(BuildingEnum.Carpentry, always(LandscapeScope.Active))
    // fell a tree on your own land
    .with(BuildingEnum.ForestHut, always(LandscapeScope.Active))
    // fell trees on your own land
    .with(BuildingEnum.PrintingOffice, always(LandscapeScope.Active))
    .otherwise(always(undefined))

const ownerIndex = (building: string, players: Tableau[]): number =>
  findIndex((player: Tableau) => includes(building, allBuiltBuildings(player.landscape)), players)

export const playersForScope =
  (state: GameState) =>
  (scope: LandscapeScope | undefined, building: string): number[] => {
    const players = state.players ?? []
    const active = state.frame?.activePlayerIndex ?? -1
    const all = range(0, players.length)
    return match(scope)
      .with(LandscapeScope.Active, () => [active])
      .with(LandscapeScope.Owner, () => filter((i: number) => i >= 0, [ownerIndex(building, players)]))
      .with(LandscapeScope.Any, () => all)
      .with(LandscapeScope.Other, () => filter((i: number) => i !== active, all))
      .otherwise(() => [])
  }

// The indexes of the players whose landscape the "col row" coordinates in the
// completions of this partial command are on.
export const landscapePlayers = (state: GameState, partial: string[]): number[] => {
  const active = state.frame?.activePlayerIndex ?? -1
  return match(head(partial))
    .with(GameCommandEnum.BUILD, () => (state.frame?.neutralBuildingPhase ? [1] : [active]))
    .with(GameCommandEnum.SETTLE, GameCommandEnum.FELL_TREES, GameCommandEnum.CUT_PEAT, () => [active])
    .with(GameCommandEnum.USE, () => playersForScope(state)(landscapeScope(partial[1] ?? ''), partial[1] ?? ''))
    .otherwise(() => [])
}
