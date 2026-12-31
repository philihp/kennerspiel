import { allPass, both, is, isNil, propIs, propSatisfies } from 'ramda'

// A game on a PDS is a tree of records, like a thread of posts.
//
//   com.kennerspiel.ora.game   the first record. Its command is the CONFIG of the game.
//   com.kennerspiel.ora.move   a reply. It points to the first record (root) and to the record before it (parent).
//
// The replies of one line of the tree are, in sequence: one SEAT for each player, then START, then the moves.
// Two replies to the same parent make two lines, thus the tree keeps each variation of a game.

export const GAME = 'com.kennerspiel.ora.game'
export const MOVE = 'com.kennerspiel.ora.move'

export type StrongRef = { uri: string; cid: string }
export type Reply = { root: StrongRef; parent: StrongRef }

// `rules` is the version of the game engine: `hathora-et-labora-game@0.22.0` (see rules.ts). Old records have none.
export type GameRecord = { $type: typeof GAME; command: string; createdAt: string; rules?: string }
export type MoveRecord = { $type: typeof MOVE; command: string; createdAt: string; reply: Reply }

// what com.atproto.repo.getRecord and listRecords give for one record
export type RepoRecord = { uri: string; cid: string; value: unknown }

// a record of the tree, with its address. The did is the account that wrote it.
export type Node = {
  uri: string
  cid: string
  did: string
  command: string
  createdAt: string
  reply?: Reply
  // only on the first record of a game
  rules?: string
}

export type AtUri = { did: string; collection: string; rkey: string }

const AT_URI = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/

export const parseAtUri = (uri: string): AtUri | undefined => {
  const [, did, collection, rkey] = AT_URI.exec(uri) ?? []
  return did === undefined ? undefined : { did, collection, rkey }
}

export const atUri = ({ did, collection, rkey }: AtUri): string => `at://${did}/${collection}/${rkey}`

export const refOf = ({ uri, cid }: StrongRef): StrongRef => ({ uri, cid })

const isString = is(String)

const isStrongRef: (ref: unknown) => boolean = both(is(Object), allPass([propIs(String, 'uri'), propIs(String, 'cid')]))

const isReply: (reply: unknown) => boolean = both(
  is(Object),
  allPass([propSatisfies(isStrongRef, 'root'), propSatisfies(isStrongRef, 'parent')])
)

const hasCommand: (value: unknown) => boolean = both(
  is(Object),
  allPass([propSatisfies(isString, 'command'), propSatisfies(isString, 'createdAt')])
)

const isGameValue: (value: unknown) => boolean = both(hasCommand, propSatisfies(isNil, 'reply'))
const isMoveValue: (value: unknown) => boolean = both(hasCommand, propSatisfies(isReply, 'reply'))

const inCollection =
  (collection: string) =>
  (record: RepoRecord): boolean =>
    parseAtUri(record.uri)?.collection === collection

const isGame: (record: RepoRecord) => boolean = both(inCollection(GAME), propSatisfies(isGameValue, 'value'))
const isMove: (record: RepoRecord) => boolean = both(inCollection(MOVE), propSatisfies(isMoveValue, 'value'))

// a record that is not a game or a move of this lexicon gives undefined
export const toNode = (record: RepoRecord): Node | undefined => {
  if (!isGame(record) && !isMove(record)) return undefined
  const { command, createdAt, reply } = record.value as MoveRecord
  const { rules } = record.value as GameRecord
  const { did } = parseAtUri(record.uri) as AtUri
  return {
    uri: record.uri,
    cid: record.cid,
    did,
    command,
    createdAt,
    ...(reply ? { reply: { root: refOf(reply.root), parent: refOf(reply.parent) } } : {}),
    ...(reply === undefined && isString(rules) ? { rules } : {}),
  }
}

export const gameRecord = (command: string, createdAt: string, rules: string): GameRecord => ({
  $type: GAME,
  command,
  createdAt,
  rules,
})

export const moveRecord = (command: string, createdAt: string, root: StrongRef, parent: StrongRef): MoveRecord => ({
  $type: MOVE,
  command,
  createdAt,
  reply: { root: refOf(root), parent: refOf(parent) },
})

// the root of the tree that a node is in. The first record is its own root.
export const rootOf = (node: Node): StrongRef => node.reply?.root ?? refOf(node)

// The address of a node on the website is its AT-URI with "/at/" in place of "at://"
const SITE_PREFIX = '/at/'

export const pathOfUri = (uri: string): string => uri.replace(/^at:\/\//, SITE_PREFIX)

export const uriOfPath = (pathname: string): string | undefined => {
  const uri = decodeURIComponent(pathname).replace(/\/$/, '').replace(SITE_PREFIX, 'at://')
  return parseAtUri(uri) === undefined ? undefined : uri
}
