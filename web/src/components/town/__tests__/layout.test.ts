import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { initialState, reducer, GameState, Tableau } from '@kennerspiel/ora'
import { map, reduce, split } from 'ramda'
import {
  basesOf,
  cellAtPoint,
  cellOfCommand,
  centreOf,
  commandAt,
  lotAt,
  neighboursOf,
  townOf,
  wallsOf,
  wildLand,
} from '../layout'

const play = (commands: string[]): Tableau[] =>
  (
    reduce(
      (state: GameState, command: string[]) => reducer(state, command) as GameState,
      initialState as GameState,
      map((command: string) => split(' ', command), commands)
    ) as GameState
  ).players as Tableau[]

const players = play(['CONFIG 4 france long', 'START 74239 R G W B'])

describe('town layout', () => {
  it('puts the lands in bands with free rows between them', () => {
    assert.deepEqual(basesOf(players), [0, -4, -8, -12])
  })

  it('puts a landscape tile at col = column index - 2 and row = base - row index', () => {
    const town = townOf(players)
    const cell = town.at(4, -4)
    assert.equal(cell?.pi, 1)
    assert.equal(cell?.i, 0)
    assert.equal(cell?.land, 'H')
    assert.equal(commandAt(players, cell!), '4 0')
    assert.equal(cellOfCommand(town, players, 1, '4 0'), cell)
  })

  it('draws the cells with the larger col + row first', () => {
    const sums = map(({ col, row }) => col + row, townOf(players).cells)
    assert.deepEqual(
      sums,
      [...sums].sort((a, b) => b - a)
    )
  })

  it('fills the map where no player has land', () => {
    const town = townOf(players)
    assert.equal(town.at(0, -2), undefined)
    assert.equal(town.cells.find(({ col, row }) => col === 0 && row === -2)?.land, 'P')
    assert.deepEqual(
      map((col) => wildLand(col, 0), [-2, -1, 0, 5, 6]),
      ['W', 'C', 'P', 'H', 'M']
    )
    assert.equal(wildLand(6, -1), '.')
  })

  it('finds the cell below a point', () => {
    assert.deepEqual(cellAtPoint(...centreOf({ col: 3, row: -5 })), [3, -5])
  })

  it('moves the lands below when a land gets one more row', () => {
    const [first, ...rest] = players
    const grown = [{ ...first, landscape: [first.landscape[0], ...first.landscape], landscapeOffset: 1 }, ...rest]
    assert.deepEqual(basesOf(grown), [0, -5, -9, -13])
    assert.equal(commandAt(grown, townOf(grown).at(4, -1)!), '4 0')
  })

  it('offers a district in the row directly above or below the land, and a plot at its sides', () => {
    const town = townOf(players)
    assert.deepEqual(lotAt(town, players, 1, 2, -3)?.kind, 'district')
    assert.equal(lotAt(town, players, 1, 2, -3)?.y, -1)
    assert.equal(lotAt(town, players, 1, 2, -6)?.y, 2)
    assert.equal(lotAt(town, players, 1, 2, -2), undefined)
    assert.equal(lotAt(town, players, 1, 2, -4), undefined)
    const coast = lotAt(town, players, 1, -1, -4)
    assert.equal(coast?.side, 'COAST')
    assert.equal(coast?.y, 0)
    assert.equal(coast?.cells.length, 4)
    assert.equal(lotAt(town, players, 1, 6, -5)?.side, 'MOUNTAIN')
  })

  it('gives only the neighbours on the land of the same player', () => {
    const town = townOf(players)
    assert.deepEqual(
      map(({ col, row }) => [col, row], neighboursOf(town, town.at(0, -4)!)),
      [
        [1, -4],
        [0, -5],
      ]
    )
  })

  it('puts the cloister wall on the edges with no cloister on the other side', () => {
    const cloister = (col: number, row: number) => row === 0 && (col === 0 || col === 1)
    assert.deepEqual(wallsOf(cloister, { col: 0, row: 0, land: 'P' }), [['wall-ne'], ['wall-se', 'wall-sw']])
    assert.deepEqual(wallsOf(cloister, { col: 1, row: 0, land: 'P' }), [['wall-nw', 'wall-ne'], ['wall-sw']])
    assert.deepEqual(wallsOf(cloister, { col: 3, row: 0, land: 'P' }), [[], []])
  })
})
