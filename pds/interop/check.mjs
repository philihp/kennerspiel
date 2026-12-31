// Reads the files that `mix test --include interop` writes, and checks them with the
// reference TypeScript libraries. A failed check stops the program with exit code 1.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { P256Keypair, Secp256k1Keypair } from '@atproto/crypto'
import { decode } from '@atproto/lex-cbor'
import { parseCid } from '@atproto/lex-data'
import { MemoryBlockstore, MST, readCarWithRoot, verifyRepoCar } from '@atproto/repo'

const dir = process.argv[2]
const read = (name) => readFile(join(dir, name))
const keypairs = { p256: P256Keypair, k256: Secp256k1Keypair }

const paths = ({ creates }) =>
  creates.map(({ collection, rkey, cid }) => `${collection}/${rkey} ${cid}`).sort()

// The reverse of one write, as a relay does it to check `prevData`.
const undo = async (treePromise, { action, path, prev }) => {
  const tree = await treePromise
  return action === 'create'
    ? tree.delete(path)
    : action === 'update'
      ? tree.update(path, parseCid(prev))
      : tree.add(path, parseCid(prev))
}

const check = async ({ name, curve, did, didKey, privateKey, first, second, ops, prevData }) => {
  const keypair = await keypairs[curve].import(privateKey)
  assert.equal(keypair.did(), didKey, `${name}: did:key`)

  const one = await verifyRepoCar(await read(`${name}-1.car`), did, didKey)
  assert.deepEqual(paths(one), first, `${name}: records of the first commit`)

  const two = await verifyRepoCar(await read(`${name}-2.car`), did, didKey)
  assert.deepEqual(paths(two), second, `${name}: records of the second commit`)

  // The event blocks only: the new blocks and the proof blocks.
  const { root, blocks } = await readCarWithRoot(await read(`${name}-event.car`))
  const commit = decode(blocks.get(root))
  const tree = MST.load(new MemoryBlockstore(blocks), commit.data)
  const before = await ops.toReversed().reduce(undo, Promise.resolve(tree))
  assert.equal((await before.getPointer()).toString(), prevData, `${name}: prevData`)

  return `${name}: ok (${second.length} records)`
}

const cases = JSON.parse(await read('cases.json'))
const lines = await Promise.all(cases.map(check))
console.log(lines.join('\n'))
