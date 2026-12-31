// Uses a running PDS as the official TypeScript clients do: an account with a did:plc, a
// password session, records, the repository export, the event stream and an OAuth sign-in.
// `mix test --include interop` starts the PDS and this program.
import { strict as assert } from 'node:assert'
import { createServer } from 'node:http'
import { Agent, AtpAgent } from '@atproto/api'
import { decode, decodeAll } from '@atproto/lex-cbor'
import { NodeOAuthClient, buildAtprotoLoopbackClientMetadata } from '@atproto/oauth-client-node'
import { MemoryBlockstore, MST, readCarWithRoot, verifyRecords, verifyRepoCar } from '@atproto/repo'
import { assureValidCreationOp, formatDidDoc } from '@did-plc/lib'

const [pdsPort, plcPort] = process.argv.slice(2)
const pds = `http://localhost:${pdsPort}`
const plcUrl = `http://localhost:${plcPort}`
const game = 'com.kennerspiel.ora.game'
const move = 'com.kennerspiel.ora.move'
const handle = 'alice.localhost'
const password = 'a long password'
const log = (line) => console.log(line)

// ---- a PLC directory that checks each first operation with the reference library ----------

const documents = new Map()
const bodyOf = (req) =>
  new Promise((resolve) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString()))
  })
const send = (res, status, value) => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(value))
}
const plc = createServer(async (req, res) => {
  const did = decodeURIComponent(req.url.slice(1))
  return req.method === 'POST'
    ? assureValidCreationOp(did, JSON.parse(await bodyOf(req)))
        .then((data) => documents.set(did, formatDidDoc(data)))
        .then(() => send(res, 200, {}))
        .catch((error) => send(res, 400, { message: String(error) }))
    : documents.has(did)
      ? send(res, 200, documents.get(did))
      : send(res, 404, { message: 'not found' })
})
await new Promise((resolve) => plc.listen(Number(plcPort), '127.0.0.1', resolve))

// ---- account and password session ---------------------------------------------------------

const agent = new AtpAgent({ service: pds })
await agent.createAccount({ handle, password, inviteCode: 'interop' })
const did = agent.did
assert.match(did, /^did:plc:[a-z2-7]{24}$/)
const document = documents.get(did)
assert.deepEqual(document.alsoKnownAs, [`at://${handle}`])
const didKey = `did:key:${document.verificationMethod[0].publicKeyMultibase}`
log(`account: ok (${did}, the reference PLC library accepts the first operation)`)

const login = new AtpAgent({ service: pds })
await login.login({ identifier: handle, password })
assert.equal(login.did, did)
await login.sessionManager.refreshSession()
assert.equal((await login.com.atproto.server.getSession()).data.handle, handle)
log('session: ok (login, refresh)')

// ---- records ------------------------------------------------------------------------------

const repo = agent.com.atproto.repo
const root = (
  await repo.createRecord({
    repo: did,
    collection: game,
    record: {
      command: 'CONFIG 2 france long',
      createdAt: new Date().toISOString(),
    },
  })
).data
const ref = { uri: root.uri, cid: root.cid }
const commands = ['SEAT R', 'START 1 RG', 'COMMIT']
const moves = await commands.reduce(
  async (done, command) => {
    const list = await done
    const parent = list.at(-1)
    const made = await repo.createRecord({
      repo: did,
      collection: move,
      record: { command, reply: { root: ref, parent } },
    })
    return [...list, { uri: made.data.uri, cid: made.data.cid }]
  },
  Promise.resolve([ref])
)
const listed = (await repo.listRecords({ repo: handle, collection: move, reverse: true })).data.records
assert.deepEqual(
  listed.map(({ value }) => value.command),
  commands
)
assert.deepEqual(listed.at(-1).value.reply.parent, moves.at(-2))
const rkey = root.uri.split('/').at(-1)
assert.equal((await repo.getRecord({ repo: did, collection: game, rkey })).data.cid, root.cid)
await repo.putRecord({
  repo: did,
  collection: game,
  rkey: 'self',
  record: { command: 'one' },
})
await repo.putRecord({
  repo: did,
  collection: game,
  rkey: 'self',
  record: { command: 'two' },
})
await repo.applyWrites({
  repo: did,
  writes: [
    {
      $type: 'com.atproto.repo.applyWrites#create',
      collection: move,
      value: { command: 'x' },
    },
  ],
})
await repo.deleteRecord({ repo: did, collection: game, rkey: 'self' })
assert.deepEqual((await repo.describeRepo({ repo: did })).data.collections, [game, move])
log('records: ok (create, list, get, put, batch, delete)')

// ---- export and proof ---------------------------------------------------------------------

const car = (await agent.com.atproto.sync.getRepo({ did })).data
const verified = await verifyRepoCar(car, did, didKey)
assert.equal(verified.creates.length, 5)
const proof = (await agent.com.atproto.sync.getRecord({ did, collection: game, rkey })).data
const [claim] = await verifyRecords(proof, did, didKey)
assert.equal(claim.record.command, 'CONFIG 2 france long')
log('export: ok (the reference library accepts the repository and the record proof)')

// ---- event stream -------------------------------------------------------------------------

const events = await new Promise((resolve, reject) => {
  const socket = new WebSocket(`ws://localhost:${pdsPort}/xrpc/com.atproto.sync.subscribeRepos?cursor=0`)
  const frames = []
  socket.binaryType = 'arraybuffer'
  socket.onerror = reject
  socket.onmessage = ({ data }) => {
    frames.push([...decodeAll(new Uint8Array(data))])
    return frames.length === 11 ? (socket.close(), resolve(frames)) : undefined
  }
})
assert.deepEqual(
  events.map(([, body]) => body.seq),
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
)
assert.deepEqual(
  events.slice(0, 3).map(([header]) => header.t),
  ['#identity', '#account', '#commit']
)
const undo = async (treePromise, { action, path, prev }) => {
  const tree = await treePromise
  return action === 'create' ? tree.delete(path) : action === 'update' ? tree.update(path, prev) : tree.add(path, prev)
}
const checks = await Promise.all(
  events
    .filter(([header, body]) => header.t === '#commit' && body.prevData)
    .map(async ([, body]) => {
      const { root: head, blocks } = await readCarWithRoot(body.blocks)
      assert.equal(head.toString(), body.commit.toString())
      const tree = MST.load(new MemoryBlockstore(blocks), decode(blocks.get(head)).data)
      const before = await body.ops.toReversed().reduce(undo, Promise.resolve(tree))
      return (await before.getPointer()).toString() === body.prevData.toString()
    })
)
assert.equal(checks.length, 8)
assert.ok(checks.every(Boolean))
log('events: ok (11 events from cursor 0, each commit goes back to prevData)')

// ---- OAuth sign-in with the official client ------------------------------------------------

const store = () => {
  const map = new Map()
  return {
    set: async (key, value) => void map.set(key, value),
    get: async (key) => map.get(key),
    del: async (key) => void map.delete(key),
  }
}
const scope = `atproto repo:${game}?action=create repo:${move}?action=create`
const client = new NodeOAuthClient({
  clientMetadata: buildAtprotoLoopbackClientMetadata({
    scope,
    redirect_uris: ['http://127.0.0.1:53999/callback'],
  }),
  allowHttp: true,
  plcDirectoryUrl: plcUrl,
  handleResolver: pds,
  stateStore: store(),
  sessionStore: store(),
})
const authorizeUrl = await client.authorize(handle, { scope })
const page = await fetch(authorizeUrl)
assert.equal(page.status, 200)
const [, request] = (await page.text()).match(/name="request" value="([^"]+)"/)
const form = new URLSearchParams({
  request,
  identifier: handle,
  password,
  action: 'allow',
})
const answer = await fetch(`${pds}/oauth/authorize`, {
  method: 'POST',
  redirect: 'manual',
  body: form,
})
assert.equal(answer.status, 303)
const location = new URL(answer.headers.get('location'))
const params = location.hash ? new URLSearchParams(location.hash.slice(1)) : location.searchParams
const { session } = await client.callback(params)
assert.equal(session.did, did)

const signedIn = new Agent(session)
const made = await signedIn.com.atproto.repo.createRecord({
  repo: did,
  collection: move,
  record: { command: 'BUILD', reply: { root: ref, parent: moves.at(-1) } },
})
assert.match(made.data.uri, new RegExp(`^at://${did}/${move}/`))
await assert.rejects(
  signedIn.com.atproto.repo.createRecord({
    repo: did,
    collection: 'com.example.other',
    record: {},
  })
)
await assert.rejects(
  signedIn.com.atproto.repo.deleteRecord({
    repo: did,
    collection: move,
    rkey: made.data.uri.split('/').at(-1),
  })
)

const restored = await client.restore(did, true)
await new Agent(restored).com.atproto.repo.createRecord({
  repo: did,
  collection: game,
  record: { command: 'CONFIG 1 france short' },
})
await restored.signOut()
await assert.rejects(client.restore(did, true))
log('oauth: ok (PAR, sign-in page, token, DPoP writes, scope limits, refresh, sign-out)')

plc.close()
process.exit(0)
