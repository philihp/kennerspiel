import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { infoOf, prettyToken, sayCommand } from '../info'

describe('town info', () => {
  it('reads a building from the engine', () => {
    const info = infoOf('F03')
    assert.equal(info.name, 'Grain Storage')
    assert.equal(info.tile, 'F03')
    assert.deepEqual(info.cost, [
      ['wood', 1],
      ['straw', 1],
    ])
    assert.equal(info.settlement, false)
    assert.equal(info.action, 'Pay 1 coin, take 6 grain.')
  })

  it('reads a settlement with its food and energy cost', () => {
    const info = infoOf('SR1')
    assert.equal(info.settlement, true)
    assert.equal(info.tile, 'S1')
    assert.deepEqual(info.cost, [
      ['food', 1],
      ['energy', 1],
    ])
    assert.equal(info.action, undefined)
  })

  it('gives an empty info for a code that the engine does not know', () => {
    assert.equal(infoOf('').tile, undefined)
    assert.equal(infoOf('grape').name, 'grape')
  })

  it('says a token in plain words', () => {
    assert.equal(prettyToken(''), 'Do it now')
    assert.equal(prettyToken('PnPn'), '2 coin')
    assert.equal(prettyToken('WoJo'), '1 wood, with the joker token')
    assert.equal(prettyToken('PLAINS'), 'Plains')
    assert.equal(prettyToken('G01'), 'Priory')
  })

  it('says a command without its coordinates and its comment', () => {
    assert.equal(sayCommand('BUILD F03 3 1'), 'Build Grain Storage')
    assert.equal(sayCommand('FELL_TREES 1 0 #1798862585'), 'Fell trees')
    assert.equal(sayCommand('WORK_CONTRACT LW1 Pn'), 'Work contract White Clay Mound 1 coin')
  })
})
