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

const { whoLabel } = await import('../who')

const did = 'did:plc:abcdefghijklmnopqrstuvwx'
const label = whoLabel(did)

describe('app/at/who', () => {
  describe('whoLabel', () => {
    it('shows the start of the DID and says that the handle loads, while the network has not answered', () => {
      assert.deepEqual(label({ loading: true }), { text: 'abcdefghijkl', title: `Loading the handle of ${did}` })
    })
    it('shows the handle when the network confirms it', () => {
      assert.deepEqual(label({ loading: false, handle: 'alice.test' }), { text: '@alice.test', title: did })
    })
    it('shows the start of the DID when the account has no confirmed handle', () => {
      assert.deepEqual(label({ loading: false }), { text: 'abcdefghijkl', title: did })
    })
  })
})
