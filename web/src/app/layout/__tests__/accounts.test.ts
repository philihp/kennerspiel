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

const { accountsLabel } = await import('../accounts')

describe('app/layout/accounts', () => {
  describe('accountsLabel', () => {
    it('says that it loads while the atproto session loads and there is no login on this server', () => {
      assert.equal(accountsLabel('loading'), 'Loading…')
    })
    it('does not show the loading when the person has a login on this server', () => {
      assert.equal(accountsLabel('loading', undefined, 'a@example.com'), 'Accounts')
    })
    it('asks the person to sign in when the atproto session loaded with no account', () => {
      assert.equal(accountsLabel('signedOut'), 'Sign in')
    })
    it('shows the accounts when the atproto account loaded', () => {
      assert.equal(accountsLabel('signedIn', 'did:plc:a'), 'Accounts')
    })
  })
})
