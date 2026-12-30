'use client'

import Link from 'next/link'
import { descend, groupBy, head, isEmpty, map, prop, sortWith, values } from 'ramda'
import { useEffect, useState } from 'react'
import { GAME, MOVE, Node, pathOfUri, rootOf } from '@/atproto/records'
import { useAtprotoContext } from '@/context/AtprotoContext'
import { Who } from './who'

export type GameEntry = {
  // the address of the first record of the game
  root: string
  // the newest record of the account in the game
  latest: Node
}

const newestFirst = sortWith<Node>([descend(prop('createdAt'))])

// A repo has the games that its account made, and the replies of its account to all games.
// One entry for each game, with the newest record of the account in it. The newest game is first.
export const gamesOf = (records: Node[]): GameEntry[] => {
  const byGame = groupBy((node: Node) => rootOf(node).uri, records)
  const entries = map((nodes) => head(newestFirst(nodes ?? [])) as Node, values(byGame))
  return map((latest) => ({ root: rootOf(latest).uri, latest }), newestFirst(entries))
}

const Entry = ({ entry: { root, latest } }: { entry: GameEntry }) => {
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

  return (
    <li>
      <Link href={pathOfUri(latest.uri)}>{first?.command ?? 'Game'}</Link>
      {first && (
        <>
          {' by '}
          <Who did={first.did} />
        </>
      )}
      {', your last record: '}
      <code>{latest.command}</code>{' '}
      <time dateTime={latest.createdAt}>{new Date(latest.createdAt).toLocaleString()}</time>
    </li>
  )
}

export const YourGames = () => {
  const { did, status, source } = useAtprotoContext()
  const [found, setFound] = useState<{ did: string; entries: GameEntry[] }>()

  useEffect(() => {
    if (did === undefined) return
    let current = true
    Promise.all([source.recent(did, GAME, 1), source.recent(did, MOVE, 3)])
      .then(([games, moves]) => current && setFound({ did, entries: gamesOf([...games, ...moves]) }))
      .catch(() => current && setFound({ did, entries: [] }))
    return () => {
      current = false
    }
  }, [did, source])

  if (status === 'loading') return <p>…</p>
  if (did === undefined) return <p>Sign in to see the games that have your records.</p>
  if (found?.did !== did) return <p>Reading your games from your PDS…</p>
  if (isEmpty(found.entries)) return <p>You have no games.</p>
  return (
    <ul>
      {map(
        (entry) => (
          <Entry key={entry.root} entry={entry} />
        ),
        found.entries
      )}
    </ul>
  )
}
