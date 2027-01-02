'use client'

import { splitTimestamp } from '@kennerspiel/ora'
import { usePathname } from 'next/navigation'
import { head, join, last } from 'ramda'
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { match } from 'ts-pattern'
import { Node, pathOfUri, refOf, uriOfPath } from '@/atproto/records'
import { rulesOf } from '@/atproto/rules'
import { judge, phaseOf, Thread } from '@/atproto/thread'
import { acceptedReplies, followFrom, lineTo, movesAfter, threadsOf, tipsAfter } from '@/atproto/tree'
import { useAtprotoContext } from '@/context/AtprotoContext'
import { Modal } from '@/components/modal'
import { nowInSeconds, stampCommand, tokenize, usesTimestamps } from '@/mcp/engine'
import { AtBoard } from './board'
import { Branches } from './branches'
import classes from './game.module.css'
import { Lobby } from './lobby'
import { useGameTree } from './useGameTree'

// The browser goes to another record of the game with the History API: the page does not load again,
// and the records that it has stay in memory. The page reads the address as an external store, thus a step
// shows before the next click, also when the clicks are fast.
const watchers = new Set<() => void>()

const go = (uri: string, replace = false) => {
  const path = pathOfUri(uri)
  if (replace) window.history.replaceState(null, '', path)
  else window.history.pushState(null, '', path)
  watchers.forEach((watcher) => watcher())
}

const watch = (watcher: () => void) => {
  watchers.add(watcher)
  window.addEventListener('popstate', watcher)
  return () => {
    watchers.delete(watcher)
    window.removeEventListener('popstate', watcher)
  }
}

const pathNow = () => window.location.pathname

export type Rollback = { uri: string; command: string; at: Date; rules: string; reason: string }

// What the page tells about a record that the rules refused: its command without the timestamp, the time of the
// move, and the rules of the game. The rules belong to the game record, thus each move of a game has the same rules.
// A command in a variant with random draws has its time in its timestamp. Other commands use the time of the record.
export const rollbackOf = (thread: Thread): Rollback | undefined => {
  if (thread.refused === undefined) return undefined
  const { node, reason } = thread.refused
  const [words, seconds] = splitTimestamp(tokenize(node.command))
  return {
    uri: node.uri,
    command: join(' ', words),
    at: seconds === undefined ? new Date(node.createdAt) : new Date(seconds * 1000),
    rules: thread.engine?.rules ?? rulesOf(head(thread.nodes)?.rules ?? node.rules),
    reason,
  }
}

// the date and time in the language and the time zone of the browser
const localTime = (at: Date): string => at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })

const RollbackDialog = ({ rollback }: { rollback: Rollback }) => {
  const [open, setOpen] = useState(true)
  const close = useCallback(() => setOpen(false), [])
  return (
    <Modal title="We moved this game back" className={classes.rollback} openModal={open} closeModal={close}>
      <p>{rollback.reason}</p>
      <p>
        This game had a move of <code>{rollback.command}</code> at{' '}
        <time dateTime={rollback.at.toISOString()} suppressHydrationWarning>
          {localTime(rollback.at)}
        </time>
        , which is not legal under the rules <code>{rollback.rules}</code>.
      </p>
      <p>
        Possibly, the move was legal when the player made it, but the game logic changed after that. With the new logic,
        the move causes a board state that is not valid. Thus, we moved this game back to its last valid state. You can
        continue the game from here.
      </p>
      <button type="button" className="primary" onClick={close}>
        OK
      </button>
    </Modal>
  )
}

const GameAt = ({ uri }: { uri: string }) => {
  const { source, reply } = useAtprotoContext()
  const { tree, seen, add, ready, failure } = useGameTree(source, uri)
  const threads = useMemo(() => threadsOf(tree), [tree])
  const replies = useMemo(() => acceptedReplies(tree, threads), [tree, threads])
  const line = useMemo(() => lineTo(tree, uri), [tree, uri])

  // the thread of a record that the rules refuse is the thread of the record before it, with the refusal
  const thread = threads[uri] ?? (line === undefined ? undefined : judge(line))
  const tip = last(thread?.nodes ?? [])
  const next = tip === undefined ? [] : movesAfter(replies, tip.uri)

  // The reader follows the game: when the reader is at the end of a line and one reply comes, the page goes to it.
  // A reply that was there when the reader came is not followed, thus the reader can look at an earlier record.
  const [arrival, setArrival] = useState<{ uri: string; at: number }>()
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ready) setArrival({ uri, at: Date.now() })
  }, [uri, ready])
  const [newcomer] = next
  const arrivedAt = arrival?.uri === uri && tip?.uri === uri ? arrival.at : undefined
  const follows =
    arrivedAt === undefined ? undefined : followFrom(replies, (node) => (seen[node.uri] ?? 0) > arrivedAt, uri)?.uri
  useEffect(() => {
    if (follows !== undefined) go(follows, true)
  }, [follows])

  const send = useCallback(
    async (command: string) => {
      if (thread === undefined || tip === undefined) return
      const stamped = usesTimestamps(thread.commands) ? stampCommand(command, nowInSeconds()) : command
      const node: Node = await reply(refOf(thread.nodes[0]), refOf(tip), stamped)
      add([node])
      go(node.uri, true)
    },
    [thread, tip, reply, add]
  )

  if (thread === undefined || tip === undefined)
    return failure ? (
      <p role="alert">This record cannot be read from the network: {failure}</p>
    ) : (
      <p>Reading the game from the network…</p>
    )

  const before = thread.nodes.length > 1 ? thread.nodes[thread.nodes.length - 2] : undefined
  const rollback = rollbackOf(thread)

  return (
    <>
      {rollback && <RollbackDialog key={rollback.uri} rollback={rollback} />}
      <Branches next={next} tips={tipsAfter(replies, threads, tip.uri)} threads={threads} here={thread} onGo={go} />
      {match(phaseOf(thread))
        .with('lobby', () => <Lobby thread={thread} onSend={send} />)
        .with('playing', 'finished', () => (
          <AtBoard
            thread={thread}
            onSend={send}
            onBack={before && (() => go(before.uri))}
            onForward={newcomer && (() => go(newcomer.uri))}
          />
        ))
        .with('empty', () => <p role="alert">This record is not a game.</p>)
        .exhaustive()}
    </>
  )
}

export const Game = () => {
  const pathAtLoad = usePathname()
  const uri = uriOfPath(useSyncExternalStore(watch, pathNow, () => pathAtLoad))
  return uri === undefined ? (
    <p role="alert">This address is not the address of a game record.</p>
  ) : (
    <GameAt uri={uri} />
  )
}
