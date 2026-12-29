import { equals, length, reduce, sortBy, identity, split, uniq } from 'ramda'
import { describe, it, expect } from '../../testHelpers'
import { GameState } from '../../types'
import { initialState } from '../../state'
import { reducer } from '../../reducer'
import { removeWonder } from '../state'
import { WONDER_TILES, dealWonderTiles, takeWonderTiles } from '../wonders'

const play = reduce<string, GameState | undefined>(
  (state, command) => state && reducer(state, split(' ', command)),
  initialState
)

const RAND_GEN_BEFORE = {
  state: { hi: 2610101824, lo: 1147368672 },
  streamId: { hi: 0, lo: 84139 },
  variant: 'pcg32',
  outputFnType: 0,
  streamScheme: 0,
}

const withWonders = (wonders: number, state: GameState): GameState => ({
  ...state,
  players: [{ ...state.players![0], wonders }, ...state.players!.slice(1)],
})

describe('board/wonders', () => {
  describe('WONDER_TILES', () => {
    it('has 26 different ids, W01 to W26', () => {
      expect(length(uniq(WONDER_TILES))).toBe(26)
      expect(WONDER_TILES[0]).toBe('W01')
      expect(WONDER_TILES[25]).toBe('W26')
    })
  })

  describe('dealWonderTiles', () => {
    it('gives all 26 tiles', () => {
      expect(sortBy(identity, dealWonderTiles(42))).toStrictEqual(WONDER_TILES)
    })
    it('gives the same order for the same seed', () => {
      expect(dealWonderTiles(42)).toStrictEqual(dealWonderTiles(42))
    })
    it('gives a different order for a different seed', () => {
      expect(equals(dealWonderTiles(42), dealWonderTiles(43))).toBe(false)
    })
  })

  describe('START', () => {
    it('sets the pile of tiles from the seed', () => {
      const s0 = play(['CONFIG 2 france long', 'START 42 R B'])!
      expect(s0.wonderTiles).toStrictEqual(dealWonderTiles(42))
      expect(s0.wonders).toBe(8)
    })
    it('does not take a number from the generator of the game', () => {
      const s0 = play(['CONFIG 1 france long robbins', 'START 42 R'])!
      // these are the values from before the wonder tiles
      expect(s0.randGen).toStrictEqual(RAND_GEN_BEFORE)
    })
  })

  describe('takeWonderTiles', () => {
    const s0 = play(['CONFIG 2 france long', 'START 42 R B'])!
    const [first, second, third] = dealWonderTiles(42)

    it('does nothing if the active player has no wonder', () => {
      expect(takeWonderTiles(s0)).toStrictEqual(s0)
    })
    it('gives the first tile of the pile for a new wonder', () => {
      const s1 = takeWonderTiles(withWonders(1, s0))!
      expect(s1.players![0].wonderTiles).toStrictEqual([first])
      expect(s1.wonderTiles![0]).toBe(second)
      expect(length(s1.wonderTiles!)).toBe(25)
    })
    it('keeps the tiles the player has and adds the next tile', () => {
      const s1 = takeWonderTiles(withWonders(1, s0))!
      const s2 = takeWonderTiles(withWonders(2, s1))!
      expect(s2.players![0].wonderTiles).toStrictEqual([first, second])
      expect(s2.wonderTiles![0]).toBe(third)
    })
    it('does not change a state that has no pile', () => {
      const old = withWonders(1, { ...s0, wonderTiles: undefined })
      expect(takeWonderTiles(old)).toStrictEqual(old)
    })
  })

  describe('removeWonder', () => {
    it('takes a wonder from the supply and gives its tile to the active player', () => {
      const s0 = play(['CONFIG 2 france long', 'START 42 R B'])!
      const s1 = removeWonder(withWonders(1, s0))!
      expect(s1.wonders).toBe(7)
      expect(s1.players![0].wonderTiles).toStrictEqual([dealWonderTiles(42)[0]])
      expect(s1.players![1].wonderTiles).toBeUndefined()
    })
  })
})
