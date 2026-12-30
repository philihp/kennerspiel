import { ascend, chain, descend, filter, groupBy, isEmpty, mapObjIndexed, prop, reduce, sortWith, values } from 'ramda'
import { Node } from './records'
import { EMPTY, step, Thread } from './thread'

// The records of one game that a reader knows, by their AT-URI. The reader can know only a part of the tree.
export type Tree = Record<string, Node>

export const addNodes = (tree: Tree, nodes: Node[]): Tree =>
  reduce((acc: Tree, node: Node) => ({ ...acc, [node.uri]: node }), tree, nodes)

const byAge = sortWith<Node>([ascend(prop('createdAt')), ascend(prop('uri'))])

const parentUri = (node: Node): string => node.reply?.parent.uri ?? ''

// for each record, the replies to it, the oldest first
export const repliesByParent = (tree: Tree): Partial<Record<string, Node[]>> =>
  mapObjIndexed(
    (nodes: Node[] | undefined) => byAge(nodes ?? []),
    groupBy(
      parentUri,
      filter((node: Node) => node.reply !== undefined, values(tree))
    )
  )

export const repliesTo = (tree: Tree, uri: string): Node[] => repliesByParent(tree)[uri] ?? []

/** The line from the first record to a node, or undefined when the reader does not know all of it. */
export const lineTo = (tree: Tree, uri: string, after: Node[] = []): Node[] | undefined => {
  const node = tree[uri]
  if (node === undefined || after.length > Object.keys(tree).length) return undefined
  return node.reply === undefined ? [node, ...after] : lineTo(tree, node.reply.parent.uri, [node, ...after])
}

// A thread for each record of the tree that the rules accept. A reply is read from the thread of its parent,
// thus each record is judged one time.
export type Threads = Record<string, Thread>

const grow =
  (replies: Partial<Record<string, Node[]>>) =>
  (threads: Threads, node: Node): Threads => {
    const before = node.reply === undefined ? EMPTY : threads[node.reply.parent.uri]
    const thread = before === undefined ? undefined : step(before, node)
    return thread === undefined || thread.refused !== undefined
      ? threads
      : reduce(grow(replies), { ...threads, [node.uri]: thread }, replies[node.uri] ?? [])
  }

export const threadsOf = (tree: Tree): Threads =>
  reduce(
    grow(repliesByParent(tree)),
    {},
    filter((node: Node) => node.reply === undefined, values(tree))
  )

// for each record, the replies to it that the rules accept, the oldest first
export type Replies = Partial<Record<string, Node[]>>

export const acceptedReplies = (tree: Tree, threads: Threads): Replies =>
  mapObjIndexed(
    (nodes: Node[] | undefined) => filter((node: Node) => threads[node.uri] !== undefined, nodes ?? []),
    repliesByParent(tree)
  )

export const movesAfter = (replies: Replies, uri: string): Node[] => replies[uri] ?? []

// the ends of the lines that go through a record, the longest line first
export const tipsAfter = (replies: Replies, threads: Threads, uri: string): Node[] => {
  const tips = (node: Node): Node[] =>
    isEmpty(movesAfter(replies, node.uri)) ? [node] : chain(tips, movesAfter(replies, node.uri))
  const depth = (node: Node): number => threads[node.uri]?.nodes.length ?? 0
  return sortWith<Node>([descend(depth), descend(prop('createdAt'))])(chain(tips, movesAfter(replies, uri)))
}

/**
 * Where a reader who follows the game goes from a record: along the replies, while a record has one reply and
 * that reply is new to the reader. The result is undefined when there is no such reply.
 */
export const followFrom = (replies: Replies, isNew: (node: Node) => boolean, uri: string): Node | undefined => {
  const [only, ...others] = movesAfter(replies, uri)
  return only !== undefined && isEmpty(others) && isNew(only)
    ? (followFrom(replies, isNew, only.uri) ?? only)
    : undefined
}
