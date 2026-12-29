import { createShuffle } from 'fast-shuffle'
import { createPcg32, randomInt } from 'pcg'
import { concat, drop, length, map, max, over, pipe, range, take, view } from 'ramda'
import { GameState, StateReducer, Tableau, WonderTile } from '../types'
import { activeLens } from './player'

// The Wonders add-on (issue 2142) has 26 tiles. The id of a tile is the number
// of its picture: W01 is wonder1.png. All tiles are the same in the game, each
// one is a wonder of 30 points. Only the picture is different.
const WONDER_TILE_COUNT = 26

const toWonderTile = (n: number): WonderTile => `W${`${n}`.padStart(2, '0')}`

export const WONDER_TILES: WonderTile[] = map(toWonderTile, range(1, WONDER_TILE_COUNT + 1))

// A stream of its own, so that the deal of the tiles takes no number from the
// generator of the game. A game from before the tiles thus replays the same.
const WONDER_STREAM = 26_2142

// The order of the tiles for the full game, set by the seed of START.
export const dealWonderTiles = (seed: number): WonderTile[] =>
  createShuffle(randomInt(0, 2 ** 32 - 1, createPcg32({}, seed, WONDER_STREAM))[0], WONDER_TILES)

const tilesOf = (player?: Tableau): WonderTile[] => player?.wonderTiles ?? []

const owedTiles = (player?: Tableau): number => max(0, (player?.wonders ?? 0) - length(tilesOf(player)))

// Gives the active player the next tiles of the pile, one for each wonder
// that has no tile yet. A state without a pile does not change.
export const takeWonderTiles: StateReducer = (state) => {
  if (state?.wonderTiles === undefined) return state
  const pile = state.wonderTiles
  const lens = activeLens(state)
  const owed = owedTiles(view(lens, state))
  if (owed === 0) return state
  return pipe(
    over(lens, (player: Tableau) => ({ ...player, wonderTiles: concat(tilesOf(player), take(owed, pile)) })),
    (next: GameState | undefined) => next && { ...next, wonderTiles: drop(owed, pile) }
  )(state)
}
