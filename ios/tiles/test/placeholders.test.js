import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { all, chain, equals, map, prop, propEq, uniq } from 'ramda'
import catalog from '../src/catalog.json' with { type: 'json' }
import { wanted } from '../src/manifest.js'
import { CANVAS, LODS } from '../src/standard.js'
import { placeholder, placeholders } from '../src/tiles.js'

const made = placeholders(wanted([], catalog))
const files = chain(prop('files'), made)

describe('placeholder tiles', () => {
  it('makes a ground layer and an object layer for each level of detail', () => {
    const one = placeholder(catalog.find(propEq('I08', 'id')))
    assert.deepEqual(map(prop('path'), one.files), [
      'svg/lod0/I08-ground.svg',
      'svg/lod0/I08-object.svg',
      'svg/lod1/I08-ground.svg',
      'svg/lod1/I08-object.svg',
      'svg/lod2/I08-ground.svg',
      'svg/lod2/I08-object.svg',
    ])
  })

  it('gives the same tile each time', () => {
    const entry = catalog.find(propEq('F20', 'id'))
    assert.deepEqual(placeholder(entry), placeholder(entry))
  })

  it('uses only the simple elements of the SVG subset', () => {
    assert.deepEqual(uniq(map(prop('tag'), chain(prop('shapes'), files))).sort(), ['ellipse', 'polygon', 'polyline'])
  })

  it('stays below the element limit of each level', () => {
    const over = made.filter(({ tile }) => !all(({ lod, elements }) => tile.elements[lod] <= elements, LODS))
    assert.deepEqual(
      map(({ tile }) => tile.id, over),
      []
    )
  })

  it('stays in the canvas', () => {
    const inside = ([x, y]) => x >= 0 && x <= CANVAS.width && y >= 0 && y <= CANVAS.height
    const out = files.filter(({ extent }) => !all(inside, extent))
    assert.deepEqual(map(prop('path'), out), [])
  })

  it('has no outlines in level 0', () => {
    const outlined = files.filter(
      ({ lod, shapes }) =>
        lod === 0 && shapes.some(({ tag, style }) => tag !== 'polyline' && style.stroke !== undefined)
    )
    assert.deepEqual(map(prop('path'), outlined), [])
  })

  it('writes text that a browser can read as SVG', () => {
    const { text, count } = placeholder(catalog.find(propEq('F03', 'id'))).files[1]
    assert.match(
      text,
      /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 256 384">\n<polygon points="[\d., ]+" fill="#[0-9a-f]{6}"\/>/
    )
    assert.ok(equals(text.match(/<(polygon|polyline|ellipse) /g).length, count))
  })

  it('puts the door on the edge of the walk strip', () => {
    assert.deepEqual(uniq(map(({ tile }) => tile.door[1], made)), [0.76])
    assert.ok(all(({ tile }) => tile.door[0] > 0.1 && tile.door[0] < 0.9, made))
  })

  it('keeps the tall art off the walk strip', () => {
    assert.ok(all(({ tile }) => tile.footprint[3] <= 0.75, made))
  })
})
