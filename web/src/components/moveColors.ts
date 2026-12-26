import { GameState, initialState, reducer } from 'hathora-et-labora-game'
import { PlayerColor } from 'hathora-et-labora-game/dist/types'
import { drop, dropLast, map, path, scan, split } from 'ramda'

type Reducer = (state: GameState | undefined, command: string[]) => GameState | undefined

// every state of the game: the initial state, then the state after each command
export const gameStates: (commands: string[]) => (GameState | undefined)[] = (commands) =>
  scan(reducer as Reducer, initialState, map(split(' '), commands))

// the color of the player who is to move in a state
export const moverColor = (state?: GameState): PlayerColor | undefined =>
  path<PlayerColor>(['players', state?.frame?.currentPlayerIndex ?? -1, 'color'], state)

// for each command after CONFIG and START, the color of the player who made it.
// a command is made by the player who is to move in the state before it.
export const moveColors = (states: (GameState | undefined)[]): (PlayerColor | undefined)[] =>
  map(moverColor, drop(2, dropLast(1, states)))
