import { join } from 'ramda'
import { configOf, hasStarted, LobbyConfig } from '@/mcp/config'

const COUNTRY: Record<LobbyConfig['country'], string> = { france: 'France', ireland: 'Ireland' }

const VARIANT: Record<NonNullable<LobbyConfig['variant']>, string> = {
  robbins: 'Robbins',
  'robbins!': 'Robbins, aggressive',
}

// the solo game has only one length, so its length is not shown
const detail = ({ players, length, variant }: LobbyConfig): string[] =>
  players === 1 ? [variant ? `solo (${VARIANT[variant]})` : 'solo'] : [`${length} game`]

/** The config of a game in words, from the CONFIG command in its list of commands. */
export const configLabel = (commands: string[]): string => {
  const config = configOf(commands)
  return config === undefined ? 'Not configured' : join(', ', [COUNTRY[config.country], ...detail(config)])
}

/** After the start, the CONFIG command has the number of players. Before the start, the taken seats give it. */
export const playerCount = (commands: string[], seats: number): number =>
  hasStarted(commands) ? (configOf(commands)?.players ?? seats) : seats

export const playersLabel = (count: number): string => `${count} ${count === 1 ? 'player' : 'players'}`
