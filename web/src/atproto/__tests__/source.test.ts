import { filter, includes, last, pluck } from 'ramda'
import { describe as d, it as test, expect } from '../../testHelpers'
import { backlinks, backlinksUrl, TO_ROOT } from '../backlinks'
import { nodeOfEvent } from '../live'
import { MOVE, Node, pathOfUri, toNode, uriOfPath } from '../records'
import { createSource, didDocumentUrl, repliesBy, toIdentity } from '../source'
import { judge } from '../thread'
import { ALICE, BOB, extend, gameNode, playOn, started } from './fixtures'
import { fakeNetwork, pdsOf, toRecord } from './network'

const uris = (nodes: Node[]): string[] => pluck('uri', nodes)
const count = (requests: string[], part: string): number => filter(includes(part), requests).length

d('records', () => {
  const [root, seat] = started()
  test('toNode reads a game record', () => expect(toNode(toRecord(root))).toStrictEqual(root))
  test('toNode reads a move record', () => expect(toNode(toRecord(seat))).toStrictEqual(seat))
  test('toNode refuses a move with no reply', () =>
    expect(toNode({ ...toRecord(seat), value: { command: 'SEAT R', createdAt: 'now' } })).toBeUndefined())
  test('toNode refuses a record of another collection', () =>
    expect(toNode({ ...toRecord(root), uri: `at://${ALICE}/app.bsky.feed.post/000` })).toBeUndefined())
  test('toNode refuses a record with no command', () =>
    expect(toNode({ ...toRecord(root), value: { createdAt: 'now' } })).toBeUndefined())
  test('the address of a node on the website is its AT-URI', () => {
    expect(pathOfUri(seat.uri)).toBe(`/at/${ALICE}/${MOVE}/001`)
    expect(uriOfPath(`/at/did%3Aplc%3Aalice/${MOVE}/001`)).toBe(seat.uri)
    expect(uriOfPath('/at/nothing')).toBeUndefined()
  })
})

d('identity', () => {
  test('a did:plc is in the PLC directory', () =>
    expect(didDocumentUrl('https://plc.directory', 'did:plc:abc')).toBe('https://plc.directory/did:plc:abc'))
  test('a did:web is a file on its host', () =>
    expect(didDocumentUrl('https://plc.directory', 'did:web:example.com')).toBe(
      'https://example.com/.well-known/did.json'
    ))
  test('other methods are not known', () =>
    expect(didDocumentUrl('https://plc.directory', 'did:key:z6')).toBeUndefined())
  test('toIdentity reads the PDS and the handle', () =>
    expect(
      toIdentity('did:plc:abc', {
        alsoKnownAs: ['at://alice.example'],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example/' }],
      })
    ).toStrictEqual({ did: 'did:plc:abc', pds: 'https://pds.example', handle: 'alice.example' }))
  test('toIdentity gives undefined when there is no PDS', () => expect(toIdentity('did:plc:abc', {})).toBeUndefined())
})

d('source', () => {
  d('line', () => {
    test('goes from a reply to the first record', async () => {
      const game = playOn(started(), 20)
      const source = createSource(fakeNetwork(game))
      const line = await source.line(last(game)!.uri)
      expect(uris(line)).toStrictEqual(uris(game))
      expect(judge(line).refused).toBeUndefined()
    })
    test('reads a long game with few requests', async () => {
      const game = playOn(started(), 240)
      const network = fakeNetwork(game)
      await createSource(network).line(last(game)!.uri)
      // 2 identities, 1 game record, and for each player some pages of 100 moves
      expect(count(network.requests, 'plc.directory')).toBe(2)
      expect(network.requests.length).toBeLessThan(16)
    })
    test('reads each record one time', async () => {
      const game = playOn(started(), 20)
      const network = fakeNetwork(game)
      const source = createSource(network)
      await source.line(last(game)!.uri)
      const before = network.requests.length
      await source.line(game[10].uri)
      expect(network.requests.length).toBe(before)
    })
    test('reads a line when a page of older moves is short', async () => {
      const game = playOn(started(), 30)
      const source = createSource(fakeNetwork(game, 3))
      expect(uris(await source.line(last(game)!.uri))).toStrictEqual(uris(game))
    })
    test('rejects when a record is not there', async () => {
      const game = playOn(started(), 4)
      const source = createSource(fakeNetwork(game.filter((n) => n !== game[2])))
      let failed = false
      await source.line(last(game)!.uri).catch(() => (failed = true))
      expect(failed).toBe(true)
    })
  })

  test('identity gives the PDS and the handle of an account', async () =>
    expect(await createSource(fakeNetwork([])).identity(ALICE)).toStrictEqual({
      did: ALICE,
      pds: pdsOf(ALICE),
      handle: 'alice.test',
    }))

  test('nodes reads the records of a list of addresses', async () => {
    const game = playOn(started(), 20)
    const network = fakeNetwork(game)
    const found = await createSource(network).nodes(uris(game))
    expect(new Set(uris(found))).toStrictEqual(new Set(uris(game)))
    expect(network.requests.length).toBeLessThan(12)
  })

  test('nodes leaves out an address that cannot be read', async () => {
    const game = started()
    const found = await createSource(fakeNetwork(game)).nodes([game[1].uri, `at://${BOB}/${MOVE}/nothing`])
    expect(uris(found)).toStrictEqual([game[1].uri])
  })

  test('repliesBy gives the moves of one game by its players', async () => {
    const game = playOn(started(), 10)
    const other = extend([gameNode(BOB, '900', 'CONFIG 1 france long')], BOB, '901', 'SEAT R')
    const source = createSource(fakeNetwork([...game, ...other]))
    const found = await repliesBy(source)(game[0].uri, [ALICE, BOB])
    expect(new Set(uris(found))).toStrictEqual(new Set(uris(game.slice(1))))
  })
})

d('backlinks', () => {
  test('asks the index for the records that point to a record, on all pages', async () => {
    const requests: string[] = []
    const http = async (url: string) => {
      requests.push(url)
      return url.includes('cursor=next')
        ? { records: [{ did: BOB, collection: MOVE, rkey: '002' }], cursor: null }
        : { records: [{ did: ALICE, collection: MOVE, rkey: '001' }], cursor: 'next' }
    }
    expect(await backlinks(http, 'https://index.test')('at://root', TO_ROOT)).toStrictEqual([
      `at://${ALICE}/${MOVE}/001`,
      `at://${BOB}/${MOVE}/002`,
    ])
    expect(requests[0]).toBe(backlinksUrl('https://index.test', 'at://root', TO_ROOT))
    expect(requests[0]).toContain('source=com.kennerspiel.ora.move%3Areply.root.uri')
  })
})

d('live', () => {
  const [, seat] = started()
  const record = toRecord(seat).value
  const fields = { did: ALICE, operation: 'create', collection: MOVE, rkey: '001', cid: seat.cid, record }
  test('reads a move from an event of the stream', () =>
    expect(nodeOfEvent(JSON.stringify({ $type: 'message', payload: fields }))).toStrictEqual(seat))
  test('reads a move from an event of the first version of the stream', () => {
    const { did, ...commit } = fields
    expect(nodeOfEvent(JSON.stringify({ did, kind: 'commit', commit }))).toStrictEqual(seat)
  })
  test('ignores a delete', () =>
    expect(nodeOfEvent(JSON.stringify({ payload: { ...fields, operation: 'delete' } }))).toBeUndefined())
  test('ignores text that is not JSON', () => expect(nodeOfEvent('hello')).toBeUndefined())
})
