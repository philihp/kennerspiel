import { atUri, MOVE, Node, toNode } from './records'

// Jetstream is the public stream of all new records of the network, as JSON on a WebSocket.
// A reader that listens for the move collection sees each new move of each game when it is written.

export const JETSTREAM = 'wss://jetstream.us-east.bsky.network'

export const liveUrl = (base = JETSTREAM): string =>
  `${base}/xrpc/network.bsky.jetstream.subscribeEvents?collections=${MOVE}&kinds=commit`

type Commit = { did?: string; operation?: string; collection?: string; rkey?: string; cid?: string; record?: unknown }

// the first version of Jetstream has the commit in `commit` and the account in `did`.
// The second version has all the fields in `payload`.
type Frame = { did?: string; commit?: Commit; payload?: Commit }

const commitOf = ({ did, commit, payload }: Frame): Commit => payload ?? { did, ...commit }

/** The move that an event of the stream brings. Other events give undefined. */
export const nodeOfEvent = (data: string): Node | undefined => {
  try {
    const { did, operation, collection, rkey, cid, record } = commitOf(JSON.parse(data) as Frame)
    return operation === 'create' && did && collection && rkey && cid
      ? toNode({ uri: atUri({ did, collection, rkey }), cid, value: record })
      : undefined
  } catch {
    return undefined
  }
}

/** Calls `onNode` for each new move of the network. Gives the function that stops it. */
export const listen = (onNode: (node: Node) => void, url = liveUrl()): (() => void) => {
  const socket = new WebSocket(url)
  socket.addEventListener('message', (event: MessageEvent) => {
    const node = typeof event.data === 'string' ? nodeOfEvent(event.data) : undefined
    if (node !== undefined) onNode(node)
  })
  return () => socket.close()
}
