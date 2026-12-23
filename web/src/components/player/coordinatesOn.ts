import { Tableau } from 'hathora-et-labora-game'
import { includes, indexOf } from 'ramda'

// The engine says whose landscape the "col row" coordinates of a move are on
// (controls.landscapes, by player index). A building such as Carpentry uses
// the land of the active player, also after a work contract on the
// Carpentry of another player.
export const coordinatesOn =
  (active: boolean, players: Tableau[], landscapes: number[] = []) =>
  (tableau: Tableau): boolean =>
    active && includes(indexOf(tableau, players), landscapes)
