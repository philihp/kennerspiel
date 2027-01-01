import { GameCommandConfigParams } from 'hathora-et-labora-game'
import { pickFrameFlow } from 'hathora-et-labora-game/dist/board/frame.js'
import { Frame, GameCommandEnum, OrdinalFrame, SettlementRound } from 'hathora-et-labora-game/dist/types'
import { any, includes, unfold, values } from 'ramda'

export type SettlementPhase = {
  round: SettlementRound
  // index of the player who settles now
  current: number
  // indexes of the players who settle after that, in turn order
  upcoming: number[]
}

// True for the frames that the engine gives only to settle. In a solo game, the
// same frame starts with the builds of the neutral player.
export const isSettlementFrame = (frame?: OrdinalFrame): boolean =>
  !!frame?.mainActionUsed &&
  (!!frame.neutralBuildingPhase || includes(GameCommandEnum.SETTLE, frame.bonusActions ?? []))

// The settlement phase that the game is in now, or undefined in an action round.
// The live bonusActions cannot tell this: SETTLE goes away when the player settles
// but has not yet committed, and the Castle adds SETTLE in an action round. So
// find the frame in the flow of the game, by its player and the frame that comes next.
// A solo frame does not name its player.
export const settlementPhase = (config: GameCommandConfigParams, frame: Frame): SettlementPhase | undefined => {
  const flow = pickFrameFlow(config)
  const inPhase =
    frame.mainActionUsed &&
    any(
      (candidate) =>
        isSettlementFrame(candidate) &&
        candidate.next === frame.next &&
        (candidate.currentPlayerIndex ?? frame.currentPlayerIndex) === frame.currentPlayerIndex,
      values(flow)
    )
  if (!inPhase) return undefined
  return {
    round: frame.settlementRound,
    current: frame.currentPlayerIndex,
    upcoming: unfold(
      (next: number) =>
        isSettlementFrame(flow[next]) && [flow[next].currentPlayerIndex ?? frame.currentPlayerIndex, flow[next].next],
      frame.next
    ),
  }
}
