import { Tableau } from 'hathora-et-labora-game'

export type TableauActiveContext = {
  // the context says the viewer can act in this game now
  active: boolean
  // the engine gave the viewer a move to complete
  hasControls: boolean
  // the first token of the move that the viewer builds
  command?: string
  // solo game, neutral player builds now
  soloNeutralBuild: boolean
  players: Tableau[]
  // the engine waits for input from this player
  activePlayerIndex?: number
  // the viewer controls this tableau
  ownsTableau: (tableau: Tableau) => boolean
}

// A tableau is active when the moves of the viewer go onto that landscape.
// Only the player that the engine waits for gets landscape coordinates. A
// viewer that controls more than one color (for example a hotseat game) must
// not see the coordinates on the boards of the other colors.
export const tableauActive =
  ({ active, hasControls, command, soloNeutralBuild, players, activePlayerIndex, ownsTableau }: TableauActiveContext) =>
  (tableau: Tableau): boolean =>
    active &&
    (soloNeutralBuild
      ? (command === 'BUILD' && tableau === players[1]) || (command === 'SETTLE' && tableau === players[0])
      : hasControls && ownsTableau(tableau) && tableau === players[activePlayerIndex ?? -1])
