import { any, chain, fromPairs, lift, map, range } from 'ramda'
import { costForBuilding } from './board/buildings'
import { erectableLocations } from './board/landscape'
import { payCost } from './board/player'
import { buyDistrict, buyPlot, completeBuyDistrict, completeBuyPlot } from './commands'
import { BuildingEnum, GameCommandEnum, GameState, PlayerColor, Tableau } from './types'

// the state as if this player is at the start of a normal turn
const atTurnOf = (state: GameState, playerIndex: number): GameState => ({
  ...state,
  frame: {
    ...state.frame!,
    activePlayerIndex: playerIndex,
    currentPlayerIndex: playerIndex,
    canBuyLandscape: true,
    bonusActions: [],
    neutralBuildingPhase: false,
  },
})

const afterPlot = (state: GameState): (GameState | undefined)[] =>
  completeBuyPlot(state)([]).length === 0
    ? []
    : chain(
        (y) =>
          map(
            (side) => buyPlot({ y: Number(y), side: side as 'COAST' | 'MOUNTAIN' })(state),
            completeBuyPlot(state)([GameCommandEnum.BUY_PLOT, y])
          ),
        completeBuyPlot(state)([GameCommandEnum.BUY_PLOT])
      )

const afterDistrict = (state: GameState): (GameState | undefined)[] =>
  completeBuyDistrict(state)([]).length === 0
    ? []
    : lift((y: string, side: 'PLAINS' | 'HILLS') => buyDistrict({ y: Number(y), side })(state))(
        completeBuyDistrict(state)([GameCommandEnum.BUY_DISTRICT]),
        ['PLAINS', 'HILLS']
      )

// A player can buy one landscape and then build in the same turn. So these are
// all the tableaus that a player can build from: the one they have now, and the
// one after each landscape they can buy.
const tableausToBuildFrom = (state: GameState, playerIndex: number): Tableau[] => {
  const turn = atTurnOf(state, playerIndex)
  return chain(
    (after?: GameState): Tableau[] => (after === undefined ? [] : [after.players![playerIndex]]),
    [turn, ...afterPlot(turn), ...afterDistrict(turn)]
  )
}

const canBuildFrom =
  (building: BuildingEnum) =>
  (tableau: Tableau): boolean =>
    payCost(costForBuilding(building))(tableau) !== undefined && erectableLocations(building, tableau).length > 0

type Seat = { color: PlayerColor; tableaus: Tableau[] }

// For each unbuilt building, the colors of the players who could build it if it
// was their turn now. The neutral player of a solo game is not included.
export const builders = (state: GameState): Partial<Record<BuildingEnum, PlayerColor[]>> => {
  const seats = map(
    (playerIndex): Seat => ({
      color: state.players![playerIndex].color,
      tableaus: tableausToBuildFrom(state, playerIndex),
    }),
    range(0, state.config!.players)
  )
  const colorsFor = (building: BuildingEnum): PlayerColor[] =>
    chain(({ color, tableaus }: Seat) => (any(canBuildFrom(building), tableaus) ? [color] : []), seats)
  return fromPairs(map((building): [BuildingEnum, PlayerColor[]] => [building, colorsFor(building)], state.buildings!))
}
