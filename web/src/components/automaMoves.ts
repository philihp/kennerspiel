import { GameState } from 'hathora-et-labora-game'
import { RondelToken } from 'hathora-et-labora-game/dist/types'
import { aperture, chain, drop, isNil, map } from 'ramda'

const TOKENS: RondelToken[] = ['grain', 'sheep', 'clay', 'coin', 'wood', 'joker', 'peat', 'grape', 'stone']

// landscape rows hold two columns of coast before column 0
const COLUMN_OFFSET = 2

type MaybeState = GameState | undefined

// the token which the wheel roll moved back to 0. In a solo game the arm does not
// push a token, it removes it, so a token which is in a new place was rolled
const resets = (before: GameState, after: GameState): string[] =>
  TOKENS.filter((token) => {
    const [from, to] = [before.rondel?.[token], after.rondel?.[token]]
    return !isNil(from) && !isNil(to) && from !== to
  }).map((token) => `RESET ${token}`)

// each building which is new on the neutral player's land, written like a BUILD command
const builds = (before: GameState, after: GameState): string[] =>
  (after.players?.[1]?.landscape ?? []).flatMap((tiles, row) =>
    tiles.flatMap(([, erection], col) =>
      isNil(erection) || erection === before.players?.[1]?.landscape[row]?.[col]?.[1]
        ? []
        : [`BUILD ${erection} ${col - COLUMN_OFFSET} ${row}`]
    )
  )

// the Automa moves only between frames. In a frame, a player moves the tokens, and
// in a settlement phase a player also builds on the neutral player's land
const movesBetween = ([before, after]: [MaybeState, MaybeState]): string[] =>
  before?.config?.variant === undefined || after?.frame === undefined || before.frame?.next === after.frame.next
    ? []
    : chain((moves) => moves(before, after), [resets, builds])

// for each command after CONFIG and START, the moves which the neutral player
// (Automa) made because of it. Only the solo variants with an Automa have them
export const automaMoves = (states: MaybeState[]): string[][] =>
  map(movesBetween, aperture(2, drop(2, states)) as [MaybeState, MaybeState][])
