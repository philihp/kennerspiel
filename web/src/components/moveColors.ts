import { GameState, initialState, reducer } from '@kennerspiel/ora'
import { PlayerColor } from '@kennerspiel/ora/dist/types'
import { drop, dropLast, map, path, scan, split } from 'ramda'

type Reducer = (state: GameState | undefined, command: string[]) => GameState | undefined

// one step of a replay. After a command that the engine refuses, the states stay undefined: the reducer cannot
// read a state that is not there, and it throws on a command that it cannot parse
const safely =
  (reduce: Reducer): Reducer =>
  (state, command) => {
    if (state === undefined) return undefined
    try {
      return reduce(state, command)
    } catch {
      return undefined
    }
  }

// every state of the game with one engine: the initial state, then the state after each command.
// A game on a PDS names its rules, thus it must replay with the reducer of that version (see atproto/engines.ts)
export const gameStatesWith =
  (reduce: Reducer, initial: GameState = initialState) =>
  (commands: string[]): (GameState | undefined)[] =>
    scan(safely(reduce), initial, map(split(' '), commands))

// every state of the game with the engine of this repository
export const gameStates: (commands: string[]) => (GameState | undefined)[] = gameStatesWith(reducer as Reducer)

// the color of the player who is to move in a state
export const moverColor = (state?: GameState): PlayerColor | undefined =>
  path<PlayerColor>(['players', state?.frame?.currentPlayerIndex ?? -1, 'color'], state)

// for each command after CONFIG and START, the color of the player who made it.
// a command is made by the player who is to move in the state before it.
export const moveColors = (states: (GameState | undefined)[]): (PlayerColor | undefined)[] =>
  map(moverColor, drop(2, dropLast(1, states)))
