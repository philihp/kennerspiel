'use client'

import { PlayerColor } from '@kennerspiel/ora/dist/types'
import { User } from '@supabase/supabase-js'
import { intlFormatDistance } from 'date-fns'
import Link from 'next/link'
import { descend, filter, isEmpty, join, map, pipe, sortWith, uniqBy } from 'ramda'
import { useEffect, useState } from 'react'
import { GameEntry, gamesIn } from '@/atproto/games'
import { Node, pathOfUri } from '@/atproto/records'
import { PlayerDot } from '@/components/playerDot'
import { useAtprotoContext } from '@/context/AtprotoContext'
import { configOf, hasStarted, LobbyConfig } from '@/mcp/lobby'
import { Tables } from '@/supabase.types'
import { createClient } from '@/utils/supabase/client'
import { Who } from '../at/who'
import styles from './games.module.css'

// A game lives on one of two platforms: in the atproto repos of its players, or in the database of this server.
// This list shows the games of the two platforms together, and each row says where its game lives.

export type Platform = 'atproto' | 'server'
export type Show = 'all' | Platform

type Entrant = Pick<Tables<'entrant'>, 'profile_id' | 'color'>
type Instance = Tables<'instance'> & { entrant: Entrant[] }

export type Row = {
  key: string
  // the time of the last change that this list knows
  at: string
} & ({ on: 'atproto'; entry: GameEntry } | { on: 'server'; instance: Instance })

export const atprotoRows = map((entry: GameEntry): Row => ({
  key: entry.root,
  at: entry.latest.createdAt,
  on: 'atproto',
  entry,
}))

export const serverRows = map((instance: Instance): Row => ({
  key: instance.id,
  at: instance.updated_at,
  on: 'server',
  instance,
}))

// the two platforms write a time in different ways, thus the order comes from the instant and not from the text
const newestFirst = sortWith<Row>([descend(({ at }) => Date.parse(at))])

/** The rows of the platform that the person wants to see, with the newest change first. */
export const listed = (show: Show): ((rows: Row[]) => Row[]) =>
  pipe(
    filter<Row>(({ on }) => show === 'all' || on === show),
    newestFirst
  )

const LABEL: Record<Show, string> = { all: 'All', atproto: 'atproto', server: 'This server' }
const SHOWS: Show[] = ['all', 'atproto', 'server']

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

const ago = (at: string) => intlFormatDistance(new Date(at), new Date(), { style: 'long', numeric: 'auto' })

// the first record of an atproto game has its config and the account that made it
const useFirst = (root: string): Node | undefined => {
  const { source } = useAtprotoContext()
  const [first, setFirst] = useState<Node>()
  useEffect(() => {
    let current = true
    source
      .node(root)
      .then((node) => current && setFirst(node))
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [source, root])
  return first
}

const AtprotoCells = ({ entry: { root, latest } }: { entry: GameEntry }) => {
  const first = useFirst(root)
  return (
    <>
      <th scope="row">
        <Link className="code" href={pathOfUri(latest.uri)}>
          {first?.command ?? 'Game'}
        </Link>
      </th>
      <td>
        {first && (
          <>
            {configLabel([first.command])} · {playersLabel(configOf([first.command])?.players ?? 0)}
          </>
        )}
      </td>
      <td>{first && <>made by {<Who did={first.did} />}</>}</td>
      <td>
        <span className={styles.atproto}>atproto</span>
      </td>
    </>
  )
}

const ServerCells = ({ instance, user }: { instance: Instance; user: User | null }) => (
  <>
    <th scope="row">
      <Link className="code" href={`/instance/${instance.id}`}>
        {instance.id}
      </Link>
    </th>
    <td>
      {configLabel(instance.commands)} · {playersLabel(playerCount(instance.commands, instance.entrant.length))}
    </td>
    <td>
      {map(
        ({ color, profile_id }) => (
          <span key={color} title={profile_id ?? undefined}>
            <PlayerDot color={color.slice(0, 1).toUpperCase() as PlayerColor} />
            {profile_id === user?.id ? 'you ' : ''}
          </span>
        ),
        instance.entrant
      )}
    </td>
    <td>
      <span className={styles.server}>This server</span>
    </td>
  </>
)

// the instances where the user has a seat
const useInstances = (user: User | null): Instance[] | undefined => {
  const [instances, setInstances] = useState<Instance[]>()
  const userId = user?.id
  useEffect(() => {
    if (userId === undefined) return
    let current = true
    createClient()
      .from('entrant')
      .select('instance(*, entrant(profile_id, color))')
      .eq('profile_id', userId)
      .then(({ data }) => {
        const found = map(({ instance }) => ({ ...instance, entrant: instance?.entrant ?? [] }) as Instance, data ?? [])
        // a player with more than one seat has one row for each seat
        if (current) setInstances(uniqBy(({ id }) => id, found))
      })
    return () => {
      current = false
    }
  }, [userId])
  return userId === undefined ? undefined : instances
}

// the games that have a record in the repo of the atproto account
const useEntries = (): GameEntry[] | undefined => {
  const { did, source } = useAtprotoContext()
  const [found, setFound] = useState<{ did: string; entries: GameEntry[] }>()
  useEffect(() => {
    if (did === undefined) return
    let current = true
    gamesIn(source, did)
      .then((entries) => current && setFound({ did, entries }))
      .catch(() => current && setFound({ did, entries: [] }))
    return () => {
      current = false
    }
  }, [did, source])
  return found?.did === did ? found?.entries : undefined
}

export const YourGames = ({ user }: { user: User | null }) => {
  const { did, status } = useAtprotoContext()
  const [show, setShow] = useState<Show>('all')
  const instances = useInstances(user)
  const entries = useEntries()
  const rows = listed(show)([...atprotoRows(entries ?? []), ...serverRows(instances ?? [])])
  const reading = status === 'loading' || (did !== undefined && entries === undefined) || (user && !instances)

  return (
    <>
      <p className={styles.filter}>
        {map(
          (value) => (
            <button key={value} type="button" aria-pressed={show === value} onClick={() => setShow(value)}>
              {LABEL[value]}
            </button>
          ),
          SHOWS
        )}
      </p>
      {!isEmpty(rows) && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Game</th>
                <th scope="col">Config</th>
                <th scope="col">Players</th>
                <th scope="col">Lives on</th>
                <th scope="col">Last change</th>
              </tr>
            </thead>
            <tbody>
              {map(
                (row) => (
                  <tr key={`${row.on} ${row.key}`}>
                    {row.on === 'atproto' && <AtprotoCells entry={row.entry} />}
                    {row.on === 'server' && <ServerCells instance={row.instance} user={user} />}
                    <td>
                      <time dateTime={row.at}>{ago(row.at)}</time>
                    </td>
                  </tr>
                ),
                rows
              )}
            </tbody>
          </table>
        </div>
      )}
      {reading && <p>Reading your games…</p>}
      {!reading && isEmpty(rows) && <p>You have no games here.</p>}
      {status !== 'loading' && did === undefined && show !== 'server' && (
        <p>Sign in with atproto to see your games that live on atproto.</p>
      )}
      {user === null && show !== 'atproto' && (
        <p>Log in with a Kennerspiel account to see your games on this server.</p>
      )}
    </>
  )
}
