import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { describe, it } from 'node:test'

// Node cannot load a CSS module, thus the test gives an empty module for each `.css` file
registerHooks({
  load: (url, context, nextLoad) =>
    url.endsWith('.css')
      ? { format: 'module', shortCircuit: true, source: 'export default {}' }
      : nextLoad(url, context),
})

const { rollbackOf } = await import('../game')

const game = {
  uri: 'at://a/game/1',
  cid: 'c1',
  did: 'did:plc:a',
  command: 'CONFIG 1 ireland short',
  createdAt: '2027-01-01T00:00:00Z',
  rules: 'kennerspiel/ora@0.22.0',
}
const move = (command: string) => ({
  uri: 'at://a/move/9',
  cid: 'c9',
  did: 'did:plc:a',
  command,
  createdAt: '2027-01-02T10:00:00.000Z',
})

describe('app/at/game', () => {
  describe('rollbackOf', () => {
    it('gives nothing when the rules refused no record', () => {
      assert.equal(rollbackOf({ nodes: [game], seats: [], commands: [] }), undefined)
    })

    it('takes the time from the timestamp of the command, and the rules from the game record', () => {
      const thread = {
        nodes: [game],
        seats: [],
        commands: [],
        refused: {
          node: move('WORK_CONTRACT G01 Pn #2027-01-02T09:17:51Z'),
          reason: 'The game engine refused this command.',
        },
      }
      assert.deepEqual(rollbackOf(thread), {
        uri: 'at://a/move/9',
        command: 'WORK_CONTRACT G01 Pn',
        at: new Date('2027-01-02T09:17:51Z'),
        rules: 'kennerspiel/ora@0.22.0',
        reason: 'The game engine refused this command.',
      })
    })

    it('takes the time of the record when the command has no timestamp', () => {
      const thread = { nodes: [game], seats: [], commands: [], refused: { node: move('CUT_PEAT 0 0'), reason: 'x' } }
      assert.deepEqual(rollbackOf(thread)?.at, new Date('2027-01-02T10:00:00.000Z'))
      assert.equal(rollbackOf(thread)?.command, 'CUT_PEAT 0 0')
    })
  })
})
