import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { map, prop } from 'ramda'
import { codesOf, finalTiles, landOf, manifest, parseName, tally, wanted } from '../src/manifest.js'

const catalog = [
  { id: 'G22', name: 'Quarry', kind: 'building', terrain: 'M', shape: 'house' },
  { id: 'F29', name: 'Quarry', kind: 'building', terrain: 'M', uses: 'G22' },
  { id: 'F20', name: 'Inn', kind: 'building', terrain: 'CHP', shape: 'house' },
  { id: 'S4', name: 'Fishing Village', kind: 'settlement', terrain: 'C', shape: 'village' },
]

const base = {
  version: 1,
  codes: { M: 'mountain', G22: 'G22', F20: 'F20' },
  tiles: [
    { id: 'mountain', kind: 'terrain' },
    { id: 'G22', kind: 'building', codes: ['G22'] },
    { id: 'F20', kind: 'building', codes: ['F20'], placeholder: true },
  ],
}

describe('manifest', () => {
  it('gives one tile to the cards that each player has', () => {
    assert.deepEqual(codesOf({ id: 'S4', kind: 'settlement' }), ['SR4', 'SG4', 'SB4', 'SW4'])
    assert.deepEqual(codesOf({ id: 'L1', kind: 'heartland' }), ['LR1', 'LG1', 'LB1', 'LW1'])
    assert.deepEqual(codesOf({ id: 'F20', kind: 'building' }), ['F20'])
  })

  it('puts a card on plains if the card can be there', () => {
    assert.deepEqual(map(landOf, catalog), ['mountain', 'mountain', 'plains', 'coast'])
  })

  it('reads the tile id and the layer from a file name', () => {
    assert.deepEqual(parseName('below-mountain-ground.svg'), { id: 'below-mountain', layer: 'ground' })
    assert.deepEqual(parseName('G01-object.svg'), { id: 'G01', layer: 'object' })
    assert.equal(parseName('notes.txt'), undefined)
  })

  it('wants a placeholder only for a card with no final tile and no tile of a different card', () => {
    assert.deepEqual(map(prop('id'), wanted(finalTiles(base.tiles), catalog)), ['F20', 'S4'])
  })

  it('keeps the final tiles, replaces the placeholders and adds the codes', () => {
    const fresh = [{ id: 'S4', kind: 'settlement', codes: codesOf(catalog[3]), placeholder: true }]
    const result = manifest(base, fresh, catalog)
    assert.deepEqual(map(prop('id'), result.tiles), ['mountain', 'G22', 'S4'])
    assert.deepEqual(result.codes, {
      M: 'mountain',
      G22: 'G22',
      SR4: 'S4',
      SG4: 'S4',
      SB4: 'S4',
      SW4: 'S4',
      F29: 'G22',
    })
    assert.deepEqual(tally(result), { final: 2, placeholder: 1 })
  })
})
