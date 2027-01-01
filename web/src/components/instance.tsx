import { intlFormatDistance } from 'date-fns'
import { join } from 'ramda'
import { configOf, hasStarted, LobbyConfig } from '@/mcp/config'
import { Tables } from '@/supabase.types'
import { PlayerDot } from './playerDot'
import { PlayerColor } from 'hathora-et-labora-game/dist/types'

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

type Props = {
  instance: Tables<'instance'>
  entrants?: Pick<Tables<'entrant'>, 'profile_id' | 'color'>[]
}

export const Instance = ({ instance, entrants = [] }: Props) => {
  return (
    <div
      style={{
        display: 'block',
        padding: 10,
        border: '1px solid #ccc',
        backgroundColor: '#f0f0f0',
        borderRadius: 7,
        margin: 10,
      }}
    >
      <b>
        <a href={`instance/${instance.id}`}>{instance.id}</a>
      </b>
      <div>
        {configLabel(instance.commands)} · {playersLabel(playerCount(instance.commands, entrants.length))}
      </div>
      <hr />
      {(entrants ?? []).map((entrant) => (
        <div key={entrant.profile_id}>
          <PlayerDot color={entrant.color.slice(0, 1).toUpperCase() as PlayerColor} />
          {entrant.profile_id}
        </div>
      ))}
      <hr />
      <div>
        <i>
          Last updated{' '}
          {intlFormatDistance(new Date(instance.updated_at), new Date(), { style: 'long', numeric: 'auto' })}{' '}
        </i>
      </div>
    </div>
  )
}
