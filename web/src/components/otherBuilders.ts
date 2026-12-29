import { PlayerColor } from 'hathora-et-labora-game/dist/types'
import { join, map, without } from 'ramda'
import { match } from 'ts-pattern'

const colorName = (color: PlayerColor): string =>
  match(color)
    .with(PlayerColor.Red, () => 'Red')
    .with(PlayerColor.Green, () => 'Green')
    .with(PlayerColor.Blue, () => 'Blue')
    .with(PlayerColor.White, () => 'White')
    .exhaustive()

// The builders to show to a viewer. A viewer with one seat sees the other
// players. A viewer with no seat, or with more than one, sees all of them.
export const otherBuilders = (seats: PlayerColor[], colors: PlayerColor[] = []): PlayerColor[] =>
  seats.length === 1 ? without(seats, colors) : colors

export const buildersLabel = (colors: PlayerColor[]): string =>
  colors.length === 0 ? '' : `${join(', ', map(colorName, colors))} can build this`
