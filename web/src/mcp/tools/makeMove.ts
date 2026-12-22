import { control } from 'hathora-et-labora-game'
import { GameStatusEnum } from 'hathora-et-labora-game/dist/types'
import {
  activePlayerColor,
  applyCommand,
  asPlaying,
  engineColorToEntrantColor,
  nowInSeconds,
  replay,
  stampCommand,
  tokenize,
  usesTimestamps,
} from '../engine'
import { stripComment } from 'hathora-et-labora-game'
import { renderPendingWorkContract, renderSummary } from '../render'
import { errorResult, jsonResult, ToolResult } from '../content'
import { fetchInstance } from './fetchInstance'

export const makeMove = async ({
  userId,
  instanceId,
  command,
}: {
  userId: string
  instanceId: string
  command: string
}): Promise<ToolResult> => {
  const fetched = await fetchInstance(userId, instanceId)
  if ('error' in fetched) return errorResult(fetched.error)
  const { supabase, instance, mySeats } = fetched

  // 1. seat check
  if (mySeats.length === 0) return errorResult('You are not seated in this game.')

  // 2. status check
  const playing = asPlaying(replay(instance.commands))
  if (playing === undefined)
    return errorResult('Game has not started yet. Use configure_game and start_game, or the website lobby.')
  if (playing.status === GameStatusEnum.FINISHED) return errorResult('Game is already finished.')

  // 3. turn check — any of the agent's seats may be the active player
  const activeColor = engineColorToEntrantColor(activePlayerColor(playing))
  const activeSeat = mySeats.find((s) => s.color === activeColor)
  if (!activeSeat) {
    const mine = mySeats.map((s) => s.color).join(', ')
    return errorResult(`It is not your turn: you are ${mine}, and ${activeColor} is the active player.`)
  }

  // 4. legality check — must satisfy both:
  //   a) the reducer accepts the tokens (catches bad syntax / unknown verbs), and
  //   b) `control()` lists "" as a completion of the tokens (catches partial
  //      multi-token commands like `BUILD G07` without the position — the reducer
  //      would happily apply that and park the game in a sub-step, but it isn't a
  //      complete legal command per get_legal_moves).
  // check the move without its comment. The server sets the timestamp; a note in the comment is kept
  const tokens = tokenize(stripComment(command))
  if (tokens.length === 0) return errorResult('Empty command. Use get_legal_moves to find a legal command.')
  const nextState = applyCommand(playing, tokens)
  if (nextState === undefined) {
    return errorResult(
      `Illegal move: "${tokens.join(' ')}" was rejected by the game engine. Use get_legal_moves to find a legal command.`
    )
  }
  const completions = control(playing, tokens).completion ?? []
  if (!completions.includes('')) {
    return errorResult(
      `Incomplete move: "${tokens.join(' ')}" is a valid prefix but not a complete command. Use get_legal_moves with partial=${JSON.stringify(tokens)} to see the next tokens you still need to append.`
    )
  }

  // 5. atomic append — only if no one else has moved since we replayed
  const { data, error } = await supabase.rpc('append_command', {
    p_instance_id: instance.id,
    p_expected_count: instance.commands.length,
    p_command: usesTimestamps(instance.commands) ? stampCommand(command, nowInSeconds()) : tokens.join(' '),
  })
  if (error) return errorResult(`Failed to append move: ${error.message}`)
  if (!data || data.length === 0) {
    return errorResult('Conflict: the game changed while you were deciding. Re-read it with get_game and try again.')
  }

  const [updated] = data
  const updatedState = asPlaying(replay(updated.commands))
  if (updatedState === undefined) return errorResult('Move was saved, but the resulting state could not be replayed.')
  return jsonResult({
    ok: true,
    played: tokens.join(' '),
    note: renderPendingWorkContract(updatedState)?.note,
    state: renderSummary(updatedState, updated.commands, activeSeat.color),
  })
}
