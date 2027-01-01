import {
  descend,
  filter,
  find,
  groupBy,
  isNil,
  map,
  pipe,
  prop,
  reject,
  sortWith,
  startsWith,
  uniq,
  values,
} from 'ramda'
import { AtUri, MOVE, Node, parseAtUri, RepoRecord, toNode } from './records'

// Reads game records from the network. All reads are public, and need no account.
//
// Each record is in the repo of the account that wrote it, on the PDS of that account. A reply names its parent,
// thus a reader can go from any reply to the first record of the game with no index: this is `line`.
// To find the replies to a record, a reader needs an index of the network (see backlinks.ts), or the names of
// the accounts that could reply: this is `replies`.

export type Http = (url: string) => Promise<unknown>

export type Identity = { did: string; pds: string; handle?: string }

type Service = { id: string; type: string; serviceEndpoint: string }
type DidDocument = { alsoKnownAs?: string[]; service?: Service[] }
type RecordList = { cursor?: string; records: RepoRecord[] }

export const PLC_DIRECTORY = 'https://plc.directory'

const PAGE = 100
const HANDLE_PREFIX = 'at://'
const MAX_LINE = 10000

export const httpJson =
  (fetcher: typeof fetch): Http =>
  async (url) => {
    const response = await fetcher(url, { headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`${response.status} from ${url}`)
    return response.json()
  }

export const query = (params: Record<string, string | undefined>): string =>
  new URLSearchParams(reject(isNil, params) as Record<string, string>).toString()

// a did:web is the name of a host. A did:plc is a key of the PLC directory.
export const didDocumentUrl = (plc: string, did: string): string | undefined => {
  if (startsWith('did:plc:', did)) return `${plc}/${did}`
  if (startsWith('did:web:', did))
    return `https://${decodeURIComponent(did.slice('did:web:'.length))}/.well-known/did.json`
  return undefined
}

const isPds = (service: Service): boolean =>
  service.type === 'AtprotoPersonalDataServer' && service.id.endsWith('#atproto_pds')

export const toIdentity = (did: string, doc: DidDocument): Identity | undefined => {
  const pds = find(isPds, doc.service ?? [])?.serviceEndpoint
  const handle = find(startsWith(HANDLE_PREFIX), doc.alsoKnownAs ?? [])?.slice(HANDLE_PREFIX.length)
  return pds === undefined ? undefined : { did, pds: pds.replace(/\/$/, ''), ...(handle ? { handle } : {}) }
}

export const getRecordUrl = (pds: string, uri: string): string => {
  const { did, collection, rkey } = parseAtUri(uri) as AtUri
  return `${pds}/xrpc/com.atproto.repo.getRecord?${query({ repo: did, collection, rkey })}`
}

export const listRecordsUrl = (pds: string, did: string, collection: string, cursor?: string, limit = PAGE): string =>
  `${pds}/xrpc/com.atproto.repo.listRecords?${query({ repo: did, collection, limit: String(limit), cursor })}`

const toNodes: (records: RepoRecord[]) => Node[] = pipe(map(toNode), reject(isNil)) as (records: RepoRecord[]) => Node[]

export type Source = {
  identity: (did: string) => Promise<Identity>
  /** One record. */
  node: (uri: string) => Promise<Node>
  /** The records from the first record of the game to this record. */
  line: (uri: string) => Promise<Node[]>
  /** The newest records of a collection in a repo, the newest first. */
  recent: (did: string, collection: string, pages?: number) => Promise<Node[]>
  /** The records of these addresses. Addresses that cannot be read are left out. */
  nodes: (uris: string[]) => Promise<Node[]>
  /** Puts a record that the reader got from another place (its own write, a live event) into the cache. */
  learn: (node: Node) => Node
}

export type SourceOptions = { http: Http; plc?: string }

export const createSource = ({ http, plc = PLC_DIRECTORY }: SourceOptions): Source => {
  const identities = new Map<string, Promise<Identity>>()
  const cache = new Map<string, Node>()
  // for each repo, the page of older moves that is on its way
  const pages = new Map<string, Promise<unknown>>()

  const learn = (node: Node): Node => {
    cache.set(node.uri, node)
    return node
  }

  const resolve = async (did: string): Promise<Identity> => {
    const url = didDocumentUrl(plc, did)
    if (url === undefined) throw new Error(`${did} is not a did:plc or a did:web`)
    const identity = toIdentity(did, (await http(url)) as DidDocument)
    if (identity === undefined) throw new Error(`${did} has no PDS`)
    return identity
  }

  const identity = (did: string): Promise<Identity> => {
    const known = identities.get(did)
    if (known !== undefined) return known
    const found = resolve(did)
    identities.set(did, found)
    // a failure is not kept, thus the next read tries again
    found.catch(() => identities.delete(did))
    return found
  }

  const list = async (did: string, collection: string, cursor?: string): Promise<RecordList> => {
    const { pds } = await identity(did)
    const page = (await http(listRecordsUrl(pds, did, collection, cursor))) as RecordList
    toNodes(page.records ?? []).forEach(learn)
    return page
  }

  // A player writes the moves of a game one after the other, and a PDS lists records from new to old.
  // Thus the page of records before a move has, most probably, the earlier moves of that player in the same game.
  const before = (uri: string): void => {
    const { did, collection, rkey } = parseAtUri(uri) ?? { did: '', collection: '', rkey: '' }
    if (collection !== MOVE) return
    const page = list(did, collection, rkey)
      .catch(() => undefined)
      .finally(() => pages.get(did) === page && pages.delete(did))
    pages.set(did, page)
  }

  const fetchNode = async (uri: string): Promise<Node> => {
    const { did } = parseAtUri(uri) ?? { did: '' }
    const { pds } = await identity(did)
    before(uri)
    const node = toNode((await http(getRecordUrl(pds, uri))) as RepoRecord)
    if (node === undefined) throw new Error(`${uri} is not a game record`)
    return learn(node)
  }

  const node = async (uri: string): Promise<Node> => {
    if (parseAtUri(uri) === undefined) throw new Error(`${uri} is not an AT-URI`)
    await pages.get(parseAtUri(uri)?.did ?? '')
    return cache.get(uri) ?? fetchNode(uri)
  }

  const line = async (uri: string, after: Node[] = []): Promise<Node[]> => {
    if (after.length > MAX_LINE) throw new Error('The line of replies is too long.')
    const here = await node(uri)
    return here.reply === undefined ? [here, ...after] : line(here.reply.parent.uri, [here, ...after])
  }

  const recent = async (did: string, collection: string, count = 1, cursor?: string): Promise<Node[]> => {
    const page = await list(did, collection, cursor)
    const found = toNodes(page.records ?? [])
    return count <= 1 || page.cursor === undefined || (page.records ?? []).length < PAGE
      ? found
      : [...found, ...(await recent(did, collection, count - 1, page.cursor))]
  }

  // reads the records of one repo from new to old, thus each read brings the page that has the next records
  const inSequence = (uris: string[]): Promise<Node[]> =>
    uris.reduce<Promise<Node[]>>(
      async (found, uri) => [
        ...(await found),
        ...(await node(uri)
          .then((n) => [n])
          .catch(() => [])),
      ],
      Promise.resolve([])
    )

  const nodes = async (uris: string[]): Promise<Node[]> => {
    const byRepo = groupBy((uri: string) => parseAtUri(uri)?.did ?? '', uniq(uris))
    const newestFirst = sortWith<string>([descend((uri) => parseAtUri(uri)?.rkey ?? '')])
    const found = await Promise.all(map((repo) => inSequence(newestFirst(repo ?? [])), values(byRepo)))
    return found.flat()
  }

  return { identity, node, line, recent, nodes, learn }
}

/** The moves of one game by these accounts, from their newest records. */
export const repliesBy =
  (source: Source, pages = 2) =>
  async (rootUri: string, dids: string[]): Promise<Node[]> => {
    const found = await Promise.all(map((did) => source.recent(did, MOVE, pages).catch(() => []), uniq(dids)))
    return filter((n: Node) => n.reply?.root.uri === rootUri, found.flat())
  }

export const authorsOf: (nodes: Node[]) => string[] = pipe(map(prop('did')), uniq)
