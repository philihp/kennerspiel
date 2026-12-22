import { activePlayerColor, asPlaying, engineColorToEntrantColor, replay } from '../engine'
import { renderSummary } from '../render'
import { errorResult, jsonResult, ToolResult } from '../content'
import { lobbyView } from '../lobby'
import { fetchInstance } from './fetchInstance'

export const getGame = async ({
  userId,
  instanceId,
  detail,
}: {
  userId: string
  instanceId: string
  detail: 'summary' | 'full'
}): Promise<ToolResult> => {
  const fetched = await fetchInstance(userId, instanceId)
  if ('error' in fetched) return errorResult(fetched.error)
  const { instance, entrants, mySeats } = fetched

  const myColors = mySeats.map((s) => s.color)

  const state = replay(instance.commands)
  const playing = asPlaying(state)
  if (playing === undefined) {
    return jsonResult({
      ...lobbyView({
        instanceId: instance.id,
        ownerId: instance.owner_id,
        commands: instance.commands,
        seats: entrants,
        userId,
      }),
      status: state?.status ?? 'UNKNOWN',
      note: 'Game has not started; it has no board state yet. Use join_game, leave_game, configure_game and start_game to manage the lobby.',
    })
  }

  if (detail === 'full') {
    const { randGen: _randGen, ...fullState } = playing
    return jsonResult({ instance_id: instance.id, my_colors: myColors, state: fullState })
  }

  // When the agent controls multiple seats, render from whichever of its seats
  // is currently active (so my_turn reflects the right perspective); fall back
  // to the first seat, or undefined if it controls none.
  const active = engineColorToEntrantColor(activePlayerColor(playing))
  const renderColor = myColors.find((c) => c === active) ?? myColors[0]
  return jsonResult({
    instance_id: instance.id,
    my_colors: myColors,
    ...renderSummary(playing, instance.commands, renderColor),
  })
}
