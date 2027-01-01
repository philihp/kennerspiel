import { descend, filter, last, map, sortWith, take } from 'ramda'
import { Node, parseAtUri, RepoRecord } from '../records'
import { Http, PLC_DIRECTORY } from '../source'

// A network with no real hosts: a PLC directory, and one PDS for each account, that answer from a list of nodes.

export const pdsOf = (did: string): string => `https://pds.${did.split(':')[2]}.test`

export const toRecord = ({ uri, cid, command, createdAt, reply, rules }: Node): RepoRecord => ({
  uri,
  cid,
  value: {
    $type: parseAtUri(uri)?.collection,
    command,
    createdAt,
    ...(reply ? { reply } : {}),
    ...(rules ? { rules } : {}),
  },
})

const rkeyOf = (node: Node): string => parseAtUri(node.uri)?.rkey ?? ''

export type FakeNetwork = { http: Http; requests: string[]; add: (nodes: Node[]) => void }

export const fakeNetwork = (initial: Node[], pageSize = 100): FakeNetwork => {
  const requests: string[] = []
  const nodes: Node[] = [...initial]

  const getRecord = (params: URLSearchParams): RepoRecord => {
    const uri = `at://${params.get('repo')}/${params.get('collection')}/${params.get('rkey')}`
    const node = nodes.find((n) => n.uri === uri)
    if (node === undefined) throw new Error(`404 from ${uri}`)
    return toRecord(node)
  }

  const listRecords = (params: URLSearchParams) => {
    const cursor = params.get('cursor')
    const inRepo = filter(
      (n: Node) =>
        n.did === params.get('repo') &&
        parseAtUri(n.uri)?.collection === params.get('collection') &&
        (cursor === null || rkeyOf(n) < cursor),
      nodes
    )
    const page = take(Math.min(Number(params.get('limit') ?? pageSize), pageSize), sortWith([descend(rkeyOf)], inRepo))
    return { records: map(toRecord, page), ...(page.length ? { cursor: rkeyOf(last(page) as Node) } : {}) }
  }

  const http: Http = async (address) => {
    requests.push(address)
    const url = new URL(address)
    if (address.startsWith(PLC_DIRECTORY)) {
      const did = decodeURIComponent(url.pathname.slice(1))
      return {
        alsoKnownAs: [`at://${did.split(':')[2]}.test`],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pdsOf(did) }],
      }
    }
    if (url.pathname.endsWith('com.atproto.repo.getRecord')) return getRecord(url.searchParams)
    if (url.pathname.endsWith('com.atproto.repo.listRecords')) return listRecords(url.searchParams)
    throw new Error(`404 from ${address}`)
  }

  return { http, requests, add: (more) => void nodes.push(...more) }
}
