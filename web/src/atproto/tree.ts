import {
  any,
  ascend,
  chain,
  descend,
  filter,
  groupBy,
  head,
  isEmpty,
  mapObjIndexed,
  prop,
  reduce,
  sortWith,
  values,
} from 'ramda'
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

// true if a different account has a record after this record. Then the record is not open to a take-back.
const isAnswered = (replies: Replies, did: string, node: Node): boolean =>
  any((next: Node) => next.did !== did || isAnswered(replies, did, next), movesAfter(replies, node.uri))

// the number of records in the longest line after a record
const height = (replies: Replies, node: Node): number =>
  reduce((most: number, next: Node) => Math.max(most, 1 + height(replies, next)), 0, movesAfter(replies, node.uri))

const newest = descend<Node>(prop('createdAt'))

// Which of the replies to one record stands. A reply that a different account answered stands (if there is more
// than one, the reply with the longest line). If no reply was answered, the newest reply stands: the player took
// back the older replies.
const standing = (replies: Replies, nodes: Node[]): Node | undefined => {
  if (nodes.length <= 1) return head(nodes)
  const answered = filter((node: Node) => isAnswered(replies, node.did, node), nodes)
  return isEmpty(answered)
    ? head(sortWith([newest], nodes))
    : head(sortWith([descend((node: Node) => height(replies, node)), newest], answered))
}

/**
 * The end of the main line of the game after a record: the line that all the players continue. A client that
 * shows only one line of a game shows this line. The result is undefined when the record has no replies.
 */
export const mainTip = (replies: Replies, uri: string): Node | undefined => {
  const next = standing(replies, movesAfter(replies, uri))
  return next === undefined ? undefined : (mainTip(replies, next.uri) ?? next)
}
