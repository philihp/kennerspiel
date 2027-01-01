import { filter, isEmpty, map } from 'ramda'
import { useCallback, useEffect, useRef, useState } from 'react'
import { backlinks } from '@/atproto/backlinks'
import { INDEX_URL, STREAM_URL } from '@/atproto/env'
import { otherRecords } from '@/atproto/game'
import { listen, liveUrl } from '@/atproto/live'
import { Node, rootOf } from '@/atproto/records'
import { httpJson, Source } from '@/atproto/source'
import { addNodes, Tree } from '@/atproto/tree'

const POLL_MS = 15000

// when this browser first saw each record
type Seen = Record<string, number>

type Known = { tree: Tree; seen: Seen }

const learn = ({ tree, seen }: Known, nodes: Node[], at: number): Known => {
  const fresh = filter((node: Node) => tree[node.uri]?.cid !== node.cid, nodes)
  return isEmpty(fresh)
    ? { tree, seen }
    : { tree: addNodes(tree, fresh), seen: { ...seen, ...Object.fromEntries(map((node) => [node.uri, at], fresh)) } }
}

/**
 * The records of the game that has the record at `uri`, as this browser knows them.
 *
 * 1. The line from the record to the first record of the game. A reply names its parent, thus this needs no index.
 * 2. The other records of the game: from the index of the network, and from the repos of the accounts in the game.
 * 3. New records: from the live stream of the network, and from a slow poll of 2.
 */
export const useGameTree = (source: Source, uri: string) => {
  const [known, setKnown] = useState<Known>({ tree: {}, seen: {} })
  const [failure, setFailure] = useState<{ uri: string; reason: string }>()
  // the game whose other records were read at least one time
  const [scanned, setScanned] = useState<string>()
  const latest = useRef(known)

  const add = useCallback((nodes: Node[]) => setKnown((old) => learn(old, nodes, Date.now())), [])

  useEffect(() => {
    latest.current = known
  }, [known])

  useEffect(() => {
    let current = true
    source
      .line(uri)
      .then((nodes) => current && add(nodes))
      .catch(
        (cause: unknown) =>
          current && setFailure({ uri, reason: cause instanceof Error ? cause.message : String(cause) })
      )
    return () => {
      current = false
    }
  }, [source, uri, add])

  const here = known.tree[uri]
  const rootUri = here === undefined ? undefined : rootOf(here).uri

  useEffect(() => {
    if (rootUri === undefined) return
    let current = true
    const links = INDEX_URL
      ? backlinks(
          httpJson((...args) => fetch(...args)),
          INDEX_URL
        )
      : undefined

    const scan = async () => {
      if (document.visibilityState === 'hidden') return
      const found = await otherRecords(source, links)(rootUri, latest.current.tree)
      if (!current) return
      add(found)
      setScanned(rootUri)
    }

    void scan()
    const timer = setInterval(scan, POLL_MS)
    const stop = STREAM_URL
      ? listen((node) => rootOf(node).uri === rootUri && add([source.learn(node)]), liveUrl(STREAM_URL))
      : () => undefined
    return () => {
      current = false
      clearInterval(timer)
      stop()
    }
  }, [source, rootUri, add])

  return {
    tree: known.tree,
    seen: known.seen,
    add,
    // the line to the record is known, and the other records of the game were read
    ready: rootUri !== undefined && scanned === rootUri,
    failure: failure?.uri === uri && here === undefined ? failure.reason : undefined,
  }
}
