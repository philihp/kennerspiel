import { match } from 'ts-pattern'
import { always, chain, head, includes, map, pipe, split, sum, tryCatch, without } from 'ramda'
import { pickFrameFlow } from './board/frame'
import {
  Flower,
  GameCommandEnum,
  GameState,
  OrdinalFrame,
  Controls,
  Tableau,
  Score,
  SettlementRound,
  RondelToken,
  GameStatusEnum,
} from './types'
import {
  completeBuild,
  completeCommit,
  completeConvert,
  completeCutPeat,
  completeFellTrees,
  completeSettle,
  completeUse,
  completeWorkContract,
  completeWithLaybrother,
  completeWithPrior,
  completeBuyPlot,
  completeBuyDistrict,
} from './commands'
import { upkeepEvents, upkeepIncome } from './board/frame/flowEvents'
import { goodsPoints } from './board/resource'
import { landscapePlayers } from './board/landscapeScope'
import { allBuildingPoints, allDwellingPoints } from './board/landscape'
import { introduceBuildings, roundBuildings } from './board/buildings'
import { introduceGrapeToken, introduceStoneToken } from './board/rondel'
import { reducer } from './reducer'

const computeFlow = (state: GameState) => {
  const frameFlow = pickFrameFlow(state.config!)
  const flow: Flower[] = []
  let limit = 200
  let frameIndex
  let playerIndex = state.frame!.activePlayerIndex
  let frame: OrdinalFrame = state.frame!
  let { round } = frame
  let lastSeenSettlementRound = SettlementRound.S
  do {
    round = frame.round ?? round
    playerIndex = frame.currentPlayerIndex ?? playerIndex
    const settle = !!frame.bonusActions?.includes(GameCommandEnum.SETTLE) || !!frame.neutralBuildingPhase
    lastSeenSettlementRound = frame.settlementRound ?? lastSeenSettlementRound
    flow.push({
      round,
      player: state?.players?.[playerIndex]?.color,
      settle,
      bonus: !!frame.bonusRoundPlacement,
      introduced: [
        ...(frame.upkeep?.includes(introduceBuildings) ? roundBuildings(state.config!, lastSeenSettlementRound) : []),
        ...(frame.upkeep?.includes(introduceGrapeToken) ? ['grape' as RondelToken] : []),
        ...(frame.upkeep?.includes(introduceStoneToken) ? ['stone' as RondelToken] : []),
      ],
      events: upkeepEvents(frame.upkeep),
      income: upkeepIncome(frame.upkeep),
    })
    frameIndex = frame.next
    frame = frameFlow[frame.next]
  } while (frame && frameIndex < frame.next && limit--)
  return flow
}

// The reducer rejects a command with undefined, or throws if it cannot parse it.
const isAccepted: (state: GameState, command: string[]) => boolean = tryCatch(
  (state: GameState, command: string[]) => reducer(state, command) !== undefined,
  always(false)
)

// The next tokens each command offers. These check the shape of the partial, so
// '' here only means that no more tokens are necessary.
const nextTokens = (state: GameState, partial: string[]): string[] =>
  match(head(partial))
    .with(undefined, () =>
      state.status === GameStatusEnum.FINISHED
        ? []
        : [
            ...completeUse(state)([]),
            ...completeBuild(state)([]),
            ...completeCutPeat(state)([]),
            ...completeFellTrees(state)([]),
            ...completeWorkContract(state)([]),
            ...completeBuyPlot(state)([]),
            ...completeBuyDistrict(state)([]),
            ...completeConvert(state)([]),
            ...completeSettle(state)([]),
            ...completeWithLaybrother(state)([]),
            ...completeWithPrior(state)([]),
            ...completeCommit(state)([]),
          ]
    )
    // this can be prettier with https://github.com/gvergnaud/ts-pattern/pull/139
    // git blame this line and see how it used to be, but i really want something like
    // .with([GameCommandEnum.Use, P.rest], complete.USE(state))
    .with(GameCommandEnum.USE, () => completeUse(state)(partial))
    .with(GameCommandEnum.BUILD, () => completeBuild(state)(partial))
    .with(GameCommandEnum.CUT_PEAT, () => completeCutPeat(state)(partial))
    .with(GameCommandEnum.FELL_TREES, () => completeFellTrees(state)(partial))
    .with(GameCommandEnum.WORK_CONTRACT, () => completeWorkContract(state)(partial))
    .with(GameCommandEnum.BUY_PLOT, () => completeBuyPlot(state)(partial))
    .with(GameCommandEnum.BUY_DISTRICT, () => completeBuyDistrict(state)(partial))
    .with(GameCommandEnum.CONVERT, () => completeConvert(state)(partial))
    .with(GameCommandEnum.SETTLE, () => completeSettle(state)(partial))
    .with(GameCommandEnum.WITH_LAYBROTHER, () => completeWithLaybrother(state)(partial))
    .with(GameCommandEnum.WITH_PRIOR, () => completeWithPrior(state)(partial))
    .with(GameCommandEnum.COMMIT, () => completeCommit(state)(partial))
    .otherwise(always([]))

// The completion enumeration extracted from control(). Move enumeration in the
// agent hits this once per DFS node — hundreds of times per position — so it is
// exposed on its own to skip the flow + score work control() also does.
// control() is defined in terms of this (below), so parity is structural.
//
// Some tokens offered for a coordinate are a pair, such as '3 1'. The partial is
// split again so that the pair counts as a col and a row, as in the reducer.
//
// '' tells the caller to send the partial as it is, so it is only kept when the
// reducer accepts the partial. The reducer only runs when '' is offered.
export const completions = (state: GameState, partial: string[] = []): string[] => {
  const command = chain(split(' '), partial)
  const tokens = nextTokens(state, command)
  return includes('', tokens) && !isAccepted(state, command) ? without([''], tokens) : tokens
}

// Per-player scoring extracted from control(). engine.ts reads this every
// rollout cutoff and terminal outcome, so it is exposed without the completion
// enumeration control() otherwise pays for. Neutral player is sliced off.
export const scores = (state: GameState): Score[] =>
  map(
    pipe(
      (player: Tableau): Score => ({
        goods: goodsPoints(player) + 30 * player.wonders,
        economic: allBuildingPoints(player.landscape),
        settlements: allDwellingPoints(player.landscape),
        total: -Infinity,
      }),
      (score: Score): Score => ({
        ...score,
        total: sum([...score.settlements, score.goods, score.economic]),
      })
    ),
    state.players!.slice(0, state.config!.players) // this will remove neutral player
  )

export const control = (state: GameState, partial: string[], player?: number): Controls => ({
  active: player === state.frame!.activePlayerIndex,
  flow: computeFlow(state),
  partial,
  completion: completions(state, partial),
  landscapes: landscapePlayers(state, partial),
  score: scores(state),
})
