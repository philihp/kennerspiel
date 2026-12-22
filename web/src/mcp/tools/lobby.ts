import { map } from 'ramda'
import { Enums } from '@/supabase.types'
import { createServiceClient } from '@/utils/supabase/service'
import { errorResult, jsonResult, ToolResult } from '../content'
import { nowInSeconds } from '../engine'
import {
  DEFAULT_SETUP,
  LobbySetup,
  hasStarted,
  isLegalSetup,
  lobbyCommands,
  lobbyView,
  mayEdit,
  mergeSetup,
  normalize,
  reseated,
  started,
} from '../lobby'

// The lobby tools: create a game, choose its mode, leave it, and start it. They do what the lobby of the
// website does, for a client that has no website (the iOS app).

type Color = Enums<'color'>
type Supabase = ReturnType<typeof createServiceClient>

const now = () => new Date().toISOString()

const seatsOf = map(({ profile_id, color }: { profile_id: string | null; color: Color }) => ({ profile_id, color }))

const load = async (supabase: Supabase, instanceId: string) => {
  const { data, error } = await supabase
    .from('instance')
    .select('id, owner_id, commands, entrant(id, profile_id, color, created_at)')
    .eq('id', instanceId)
    .order('created_at', { referencedTable: 'entrant', ascending: true })
    .single()
  return error || data === null ? undefined : data
}

const view = async (supabase: Supabase, instanceId: string, userId: string): Promise<ToolResult> => {
  const instance = await load(supabase, instanceId)
  return instance === undefined
    ? errorResult(`Instance ${instanceId} not found.`)
    : jsonResult(
        lobbyView({
          instanceId: instance.id,
          ownerId: instance.owner_id,
          commands: instance.commands,
          seats: seatsOf(instance.entrant),
          userId,
        })
      )
}

const countryAllowed = (setup: LobbySetup, irelandAllowed: boolean): boolean =>
  setup.country !== 'ireland' || irelandAllowed

const IRELAND_REFUSED = 'The Ireland variant is not available during the beta.'

export const createGame = async ({
  userId,
  color,
  setup,
  irelandAllowed,
}: {
  userId: string
  color: Color
  setup: Partial<LobbySetup>
  irelandAllowed: boolean
}): Promise<ToolResult> => {
  const wanted = normalize(1, { ...DEFAULT_SETUP, ...setup })
  if (!countryAllowed(wanted, irelandAllowed)) return errorResult(IRELAND_REFUSED)
  if (!isLegalSetup(1, wanted)) return errorResult('The engine does not accept this setup.')

  const supabase = createServiceClient()
  const { data: instance, error } = await supabase
    .from('instance')
    .insert({ owner_id: userId, commands: lobbyCommands(1, wanted), updated_at: now() })
    .select('id')
    .single()
  if (error || instance === null) return errorResult(`Failed to create the game: ${error?.message}`)

  const { error: seatError } = await supabase
    .from('entrant')
    .insert({ instance_id: instance.id, profile_id: userId, color, updated_at: now() })
  if (seatError) return errorResult(`The game ${instance.id} was created, but the seat failed: ${seatError.message}`)

  return view(supabase, instance.id, userId)
}

export const configureGame = async ({
  userId,
  instanceId,
  changes,
  irelandAllowed,
}: {
  userId: string
  instanceId: string
  changes: Partial<LobbySetup>
  irelandAllowed: boolean
}): Promise<ToolResult> => {
  const supabase = createServiceClient()
  const instance = await load(supabase, instanceId)
  if (instance === undefined) return errorResult(`Instance ${instanceId} not found.`)
  if (hasStarted(instance.commands)) return errorResult('Game has already started; its mode can no longer change.')
  const seats = seatsOf(instance.entrant)
  if (!mayEdit(userId, instance.owner_id, seats))
    return errorResult('Only the owner or a seated player can change the mode.')

  const players = Math.max(seats.length, 1)
  const wanted = normalize(players, mergeSetup(instance.commands, changes))
  if (!countryAllowed(wanted, irelandAllowed)) return errorResult(IRELAND_REFUSED)
  if (changes.variant !== undefined && wanted.variant === undefined)
    return errorResult('Only a game with one player can have a variant.')
  if (!isLegalSetup(players, wanted)) return errorResult('The engine does not accept this setup.')

  const { error } = await supabase
    .from('instance')
    .update({ commands: lobbyCommands(players, wanted), updated_at: now() })
    .eq('id', instanceId)
  if (error) return errorResult(`Failed to change the mode: ${error.message}`)
  return view(supabase, instanceId, userId)
}

export const leaveGame = async ({
  userId,
  instanceId,
  color,
}: {
  userId: string
  instanceId: string
  color?: Color
}): Promise<ToolResult> => {
  const supabase = createServiceClient()
  const instance = await load(supabase, instanceId)
  if (instance === undefined) return errorResult(`Instance ${instanceId} not found.`)
  if (hasStarted(instance.commands)) return errorResult('Game has already started; seats can no longer change.')

  const mine = instance.entrant.filter(
    (seat) => seat.profile_id === userId && (color === undefined || seat.color === color)
  )
  if (mine.length === 0) return errorResult('You have no such seat in this game.')

  const { error } = await supabase
    .from('entrant')
    .delete()
    .in(
      'id',
      mine.map((seat) => seat.id)
    )
  if (error) return errorResult(`Failed to leave the seat: ${error.message}`)

  const left = instance.entrant.length - mine.length
  await supabase
    .from('instance')
    .update({ commands: reseated(instance.commands, left), updated_at: now() })
    .eq('id', instanceId)
  return view(supabase, instanceId, userId)
}

export const startGame = async ({
  userId,
  instanceId,
  seed = (Math.random() * 100000) | 0,
}: {
  userId: string
  instanceId: string
  seed?: number
}): Promise<ToolResult> => {
  const supabase = createServiceClient()
  const instance = await load(supabase, instanceId)
  if (instance === undefined) return errorResult(`Instance ${instanceId} not found.`)
  if (hasStarted(instance.commands)) return errorResult('Game has already started.')
  const seats = seatsOf(instance.entrant)
  if (seats.length === 0) return errorResult('The game cannot start because it has no players.')
  if (!mayEdit(userId, instance.owner_id, seats))
    return errorResult('Only the owner or a seated player can start the game.')

  // The CONFIG command must agree with the seats. A seat can change while a different client has the lobby open.
  const config = reseated(instance.commands, seats.length)
  const commands = started(config, seats, seed, nowInSeconds())
  if (commands === undefined)
    return errorResult('The engine does not accept the start of this game. Choose the mode again.')

  if (config[0] !== instance.commands[0]) {
    const { error: configError } = await supabase
      .from('instance')
      .update({ commands: config, updated_at: now() })
      .eq('id', instanceId)
    if (configError) return errorResult(`Failed to start the game: ${configError.message}`)
  }

  // append_command adds START only if the lobby still has one command. Thus two clients cannot start the game twice.
  const { data, error } = await supabase.rpc('append_command', {
    p_instance_id: instanceId,
    p_expected_count: config.length,
    p_command: commands[commands.length - 1],
  })
  if (error) return errorResult(`Failed to start the game: ${error.message}`)
  if (!data || data.length === 0) return errorResult('The lobby changed while the game started. Read the game again.')

  return jsonResult({ ok: true, instance_id: instanceId, status: 'PLAYING', commands })
}
