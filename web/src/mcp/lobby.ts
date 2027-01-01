import { any, filter, find, join, map, prop, reject, startsWith, toUpper, update } from 'ramda'
import { Enums } from '@/supabase.types'
import { replay, stampCommand, usesTimestamps } from './engine'

// The lobby of a game: the time between the creation of the instance and its START command.
// These functions are pure. The tools in ./tools read and write the database.

export type LobbyCountry = 'france' | 'ireland'
export type LobbyLength = 'long' | 'short'
export type LobbyVariant = 'robbins' | 'robbins!'

export type LobbySetup = {
  country: LobbyCountry
  length: LobbyLength
  variant?: LobbyVariant
}

export type LobbyConfig = LobbySetup & { players: number }

export type Seat = { profile_id: string | null; color: Enums<'color'> }

export const DEFAULT_SETUP: LobbySetup = { country: 'france', length: 'long' }

const isConfig = startsWith('CONFIG ')
const isStart = startsWith('START ')

export const hasStarted = (commands: string[]): boolean => any(isStart, commands)

/** The setup that a number of players can have. The solo game is always long, and only the solo game has variants. */
export const normalize = (players: number, { country, length, variant }: LobbySetup): LobbySetup =>
  players === 1 ? { country, length: 'long', ...(variant ? { variant } : {}) } : { country, length }

export const configCommand = (players: number, setup: LobbySetup): string => {
  const { country, length, variant } = normalize(players, setup)
  return join(' ', ['CONFIG', String(Math.max(players, 1)), country, length, ...(variant ? [variant] : [])])
}

export const parseConfig = (command: string | undefined): LobbyConfig | undefined => {
  const [verb, players, country, length, variant] = (command ?? '').split(' ')
  return verb === 'CONFIG' && players !== undefined && country !== undefined && length !== undefined
    ? {
        players: Number(players),
        country: country as LobbyCountry,
        length: length as LobbyLength,
        ...(variant ? { variant: variant as LobbyVariant } : {}),
      }
    : undefined
}

export const configOf = (commands: string[]): LobbyConfig | undefined => parseConfig(find(isConfig, commands))

/** The setup of the lobby now, with the changes that the caller asks for. */
export const mergeSetup = (commands: string[], changes: Partial<LobbySetup>): LobbySetup => {
  const { country, length, variant } = { ...DEFAULT_SETUP, ...configOf(commands) }
  return {
    country: changes.country ?? country,
    length: changes.length ?? length,
    // a new country or length without a variant removes the variant, as the radio buttons of the website do
    variant: 'variant' in changes || changes.country || changes.length ? changes.variant : variant,
  }
}

/** The commands of a lobby for a number of seats and a setup. A lobby has only its CONFIG command. */
export const lobbyCommands = (seats: number, setup: LobbySetup): string[] => [configCommand(seats, setup)]

/** The engine is the judge of a setup. */
export const isLegalSetup = (seats: number, setup: LobbySetup): boolean =>
  replay(lobbyCommands(seats, setup)) !== undefined

const initial = (seat: Seat): string => toUpper(seat.color[0])

/** `START <seed> <colors>`, with the timestamp that the Robbins variants must have. */
export const startCommand = (commands: string[], seats: Seat[], seed: number, seconds: number): string => {
  const command = join(' ', ['START', String(seed), ...map(initial, seats)])
  return usesTimestamps(commands) ? stampCommand(command, seconds) : command
}

/** The commands after START, or undefined if the engine refuses the start. */
export const started = (commands: string[], seats: Seat[], seed: number, seconds: number): string[] | undefined => {
  const next = [...filter(isConfig, commands).slice(0, 1), startCommand(commands, seats, seed, seconds)]
  return replay(next) === undefined ? undefined : next
}

/** The commands of a lobby after its seats changed: the CONFIG command gets the new number of players. */
export const reseated = (commands: string[], seats: number): string[] => {
  const index = commands.findIndex(isConfig)
  const config = parseConfig(commands[index])
  return config === undefined || hasStarted(commands) ? commands : update(index, configCommand(seats, config), commands)
}

export const mayEdit = (userId: string, ownerId: string, seats: Seat[]): boolean =>
  userId === ownerId || any((seat: Seat) => seat.profile_id === userId, seats)

/** What a client must know to draw the lobby. */
export const lobbyView = ({
  instanceId,
  ownerId,
  commands,
  seats,
  userId,
}: {
  instanceId: string
  ownerId: string
  commands: string[]
  seats: Seat[]
  userId: string
}) => {
  const config = configOf(commands)
  const mine = filter((seat: Seat) => seat.profile_id === userId, seats)
  return {
    instance_id: instanceId,
    status: 'SETUP' as const,
    is_owner: ownerId === userId,
    config,
    seats: map((seat) => ({ color: seat.color, is_me: seat.profile_id === userId }), seats),
    my_colors: map(prop('color'), mine),
    free_colors: reject((color: Enums<'color'>) => any((seat: Seat) => seat.color === color, seats), [
      'red',
      'green',
      'blue',
      'white',
    ] as Enums<'color'>[]),
    can_start:
      config !== undefined && seats.length > 0 && mayEdit(userId, ownerId, seats) && config.players === seats.length,
    commands,
  }
}
