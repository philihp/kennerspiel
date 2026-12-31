'use client'

import Link from 'next/link'
import { isEmpty, map } from 'ramda'
import { useEffect, useState } from 'react'
import { GameEntry, gamesIn } from '@/atproto/games'
import { Node, pathOfUri } from '@/atproto/records'
import { useAtprotoContext } from '@/context/AtprotoContext'
import { Who } from './who'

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
    gamesIn(source, did)
      .then((entries) => current && setFound({ did, entries }))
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
