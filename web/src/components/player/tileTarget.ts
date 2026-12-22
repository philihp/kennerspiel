import { includes } from 'ramda'

// The token that a click on a landscape tile adds to the move, or undefined
// when the tile is not a legal target.
//
// - A coordinate ("col row") is only for the board of the active player.
//   Build, settle, fell trees, cut peat and buy plot go onto your own land.
// - A building id is unique in the game, so it is a target on any board. This
//   lets work contract and the Prior in a bonus round use the building of
//   another player.
export const tileTarget =
  (active: boolean, completion: string[]) =>
  (key: string, building?: string): string | undefined =>
    active && includes(key, completion)
      ? key
      : building !== undefined && includes(building, completion)
        ? building
        : undefined
