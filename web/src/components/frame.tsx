import { Flower } from 'hathora-et-labora-game/dist/types'
import { PlayerDot } from './playerDot'

type FrameParams = {
  frame: Flower
}

export const Frame = ({ frame }: FrameParams) => (
  <>
    {frame.settle && (
      <>
        <PlayerDot color={frame.player} />
        Settle
      </>
    )}
    {!frame.settle && frame.bonus && (
      <>
        <PlayerDot color={frame.player} /> Bonus
      </>
    )}
    {!frame.settle && !frame.bonus && (
      <>
        <PlayerDot color={frame.player} />
        Action, round {frame.round}
      </>
    )}
  </>
)
