'use client'

import { head, map } from 'ramda'
import { MouseEvent } from 'react'
import { Node, pathOfUri } from '@/atproto/records'
import { Thread } from '@/atproto/thread'
import { Threads } from '@/atproto/tree'
import { Who } from '../../../who'

type Props = {
  // the accepted replies to the record that shows
  next: Node[]
  // the ends of the lines that go through the record that shows, the longest first
  tips: Node[]
  threads: Threads
  here: Thread
  onGo: (uri: string) => void
}

const linkTo = (onGo: (uri: string) => void, uri: string) => ({
  href: pathOfUri(uri),
  onClick: (event: MouseEvent) => {
    event.preventDefault()
    onGo(uri)
  },
})

// Where the game goes on after the record that shows. A record with more than one reply is a fork of the tree.
export const Branches = ({ next, tips, threads, here, onGo }: Props) => {
  const longest = head(tips)
  if (longest === undefined) return null
  const ahead = (threads[longest.uri]?.nodes.length ?? 0) - here.nodes.length
  return (
    <aside style={{ padding: 8, marginBottom: 8, border: '1px solid #ccc' }}>
      This is not the end of the game.{' '}
      <a {...linkTo(onGo, longest.uri)}>
        Go to the newest record ({ahead} {ahead === 1 ? 'record' : 'records'} later)
      </a>
      {next.length > 1 && (
        <>
          <br />
          The game has {next.length} lines from here:
          <ul>
            {map(
              (node) => (
                <li key={node.uri}>
                  <a {...linkTo(onGo, node.uri)}>
                    <code>{node.command}</code>
                  </a>{' '}
                  by <Who did={node.did} />
                </li>
              ),
              next
            )}
          </ul>
        </>
      )}
    </aside>
  )
}
