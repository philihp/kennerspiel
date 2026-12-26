import { PlayerColor } from 'hathora-et-labora-game/dist/types'
import { match } from 'ts-pattern'

type PlayerRingProps = {
  color?: PlayerColor
}

// the white ring uses the darker grey, because the light grey is hard to see on a white page
const ringColor = (color?: PlayerColor): string | undefined =>
  match(color)
    .with(PlayerColor.Red, () => '#fb8072')
    .with(PlayerColor.Green, () => '#87a74f')
    .with(PlayerColor.Blue, () => '#80b1d3')
    .with(PlayerColor.White, () => '#b1b1b1')
    .otherwise(() => undefined)

// a hollow circle in the color of a player
export const PlayerRing = ({ color }: PlayerRingProps) => (
  <svg height="10" width="14" aria-label={color} style={{ marginRight: 2 }}>
    {ringColor(color) && <circle cx="6" cy="5" r="4" fill="none" stroke={ringColor(color)} strokeWidth="2" />}
  </svg>
)
