import { assoc, filter, pipe, view, when, whereEq } from 'ramda'
import { P, match } from 'ts-pattern'
import { addErectionAtLandscape } from '../board/erections'
import { clearNeutralBuildingPhase, onlyViaBonusActions, withFrame } from '../board/frame'
import { checkLandscapeFree, checkLandTypeMatches, erectableLocations, erectableLocationsCol } from '../board/landscape'
import { activeLens, payCost, withActivePlayer } from '../board/player'
import { costEnergy, costFood, parseResourceParam, settlementCostOptions } from '../board/resource'
import { costForSettlement } from '../board/settlements'
import {
  Cost,
  Frame,
  GameCommandEnum,
  GameCommandSettleParams,
  GameState,
  NextUseClergy,
  SettlementEnum,
  StateReducer,
} from '../types'

const payForSettlement = (settlement: SettlementEnum, resources: Cost) =>
  withActivePlayer(
    pipe(
      //
      (player) => {
        const { food, energy } = costForSettlement(settlement)
        if (costEnergy(resources) < energy) return undefined
        if (costFood(resources) < food) return undefined
        return player
      },
      payCost(resources)
    )
  )

const removeSettlementFromUnbuilt = (settlement: SettlementEnum): StateReducer =>
  withActivePlayer((player) => {
    if (!player.settlements.includes(settlement)) return undefined
    return {
      ...player,
      settlements: filter((s) => s !== settlement, player.settlements),
    }
  })

// In the solo neutral building phase, usableBuildings holds the neutral buildings which can take a work contract. That
// option ends with the settlement. If a contract is already paid, nextUse is Free, and the building stays usable.
const clearUncontractedBuildings: StateReducer = withFrame(
  when<Frame, Frame>(
    whereEq({ neutralBuildingPhase: true, nextUse: NextUseClergy.OnlyPrior }),
    assoc('usableBuildings', [])
  )
)

export const settle = ({ row, col, settlement, resources }: GameCommandSettleParams) => {
  const input = parseResourceParam(resources)
  return pipe(
    // any of these not defined here are probably shared with BUILD
    onlyViaBonusActions(GameCommandEnum.SETTLE),
    checkLandscapeFree(row, col, settlement),
    checkLandTypeMatches(row, col, settlement),
    payForSettlement(settlement, input),
    removeSettlementFromUnbuilt(settlement),
    addErectionAtLandscape(row, col, settlement),
    clearUncontractedBuildings,
    clearNeutralBuildingPhase
  )
}

export const complete =
  (state: GameState) =>
  (partial: string[]): string[] => {
    const player = view(activeLens(state), state)
    return (
      match<string[], string[]>(partial)
        .with([], () => {
          if (onlyViaBonusActions(GameCommandEnum.SETTLE)(state) === undefined) return []
          if (complete(state)([GameCommandEnum.SETTLE]).length === 0) return []
          return [GameCommandEnum.SETTLE]
        })
        .with([GameCommandEnum.SETTLE], () => {
          return filter(
            (settlement) => {
              const playerFood = costFood(player)
              const playerEnergy = costEnergy(player)
              const { food: requiredFood, energy: requiredEnergy } = costForSettlement(settlement)
              return playerFood >= requiredFood && playerEnergy >= requiredEnergy
            },
            view(activeLens(state), state).settlements
          )
        })
        .with([GameCommandEnum.SETTLE, P._], ([, settlement]) =>
          // Return all the coords which match the terrain for this building...
          erectableLocations(settlement as SettlementEnum, player)
        )
        .with([GameCommandEnum.SETTLE, P._, P._], ([, settlement, col]) =>
          erectableLocationsCol(settlement as SettlementEnum, col, player)
        )
        .with([GameCommandEnum.SETTLE, P._, P._, P._], ([, settlement, _col, _row]) =>
          settlementCostOptions(costForSettlement(settlement as SettlementEnum), player)
        )
        // completions() drops this '' if the reducer rejects the command
        .with([GameCommandEnum.SETTLE, P._, P._, P._, P._], ([, settlement, col, row, resources]) => [''])
        .otherwise(() => [])
    )
  }
