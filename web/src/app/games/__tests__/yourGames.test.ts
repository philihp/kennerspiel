import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { describe, it } from 'node:test'
import { map, prop } from 'ramda'

// Node cannot load a CSS module, thus the test gives an empty module for each `.css` file
registerHooks({
  load: (url, context, nextLoad) =>
    url.endsWith('.css')
      ? { format: 'module', shortCircuit: true, source: 'export default {}' }
      : nextLoad(url, context),
})

const { atprotoRows, configLabel, listed, playerCount, playersLabel, serverRows } = await import('../yourGames')

const entry = (root: string, createdAt: string) =>
  ({ root, latest: { uri: `${root}/move`, cid: 'cid', did: 'did:plc:a', command: 'COMMIT', createdAt } }) as never

const instance = (id: string, updated_at: string) => ({ id, updated_at, entrant: [] }) as never

const rows = [
  ...atprotoRows([entry('at://a/game/1', '2026-12-30T10:00:00.000Z'), entry('at://a/game/2', '2026-12-28T10:00:00Z')]),
  ...serverRows([instance('i1', '2026-12-31T09:00:00.123456+00:00'), instance('i2', '2026-12-29T23:30:00+02:00')]),
]

describe('app/games/yourGames', () => {
  describe('listed', () => {
    it('shows the games of the two platforms together, with the newest change first', () => {
      assert.deepEqual(map(prop('key'), listed('all')(rows)), ['i1', 'at://a/game/1', 'i2', 'at://a/game/2'])
    })
    it('orders by the instant, and not by the text of the time', () => {
      // 23:30 at +02:00 is 21:30 UTC, which is before 22:00 UTC of the same day
      const late = atprotoRows([entry('at://a/game/3', '2026-12-29T22:00:00Z')])
      assert.deepEqual(map(prop('key'), listed('all')([...rows, ...late])).slice(1, 3), [
        'at://a/game/1',
        'at://a/game/3',
      ])
    })
    it('shows only the games that live on atproto', () => {
      assert.deepEqual(map(prop('on'), listed('atproto')(rows)), ['atproto', 'atproto'])
    })
    it('shows only the games that live on this server', () => {
      assert.deepEqual(map(prop('key'), listed('server')(rows)), ['i1', 'i2'])
    })
    it('has no rows when the person has no games', () => {
      assert.deepEqual(listed('all')([]), [])
    })
  })

  describe('configLabel', () => {
    it('shows the country and the length', () =>
      assert.equal(configLabel(['CONFIG 3 ireland short', 'START 42 R G B']), 'Ireland, short game'))
    it('shows a solo game', () => assert.equal(configLabel(['CONFIG 1 france long']), 'France, solo'))
    it('shows a solo variant', () =>
      assert.equal(configLabel(['CONFIG 1 france long robbins!']), 'France, solo (Robbins, aggressive)'))
    it('shows a game with no config', () => assert.equal(configLabel([]), 'Not configured'))
  })

  describe('playerCount', () => {
    it('counts the seats before the start', () => assert.equal(playerCount(['CONFIG 1 france long'], 0), 0))
    it('reads the config after the start', () =>
      assert.equal(playerCount(['CONFIG 3 france long', 'START 42 R G B'], 2), 3))
  })

  describe('playersLabel', () => {
    it('has a singular', () => assert.equal(playersLabel(1), '1 player'))
    it('has a plural', () => assert.equal(playersLabel(0), '0 players'))
  })
})
