import { includes } from 'ramda'

// The token that a click on a landscape tile adds to the move, or undefined
// when the tile is not a legal target.
//
// - A coordinate ("col row") is only for a landscape that the engine names in
//   controls.landscapes (see coordinatesOn). Build, settle, fell trees, cut
//   peat and Carpentry go onto the land of the active player.
// - A building id is unique in the game, so it is a target on any board. This
//   lets work contract and the Prior in a bonus round use the building of
//   another player.
export const tileTarget =
  (coordinates: boolean, completion: string[]) =>
  (key: string, building?: string): string | undefined =>
    coordinates && includes(key, completion)
      ? key
      : building !== undefined && includes(building, completion)
        ? building
        : undefined
