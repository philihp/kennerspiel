import { completions, GameState } from 'hathora-et-labora-game'
import { equals, includes, isEmpty, reject, split } from 'ramda'

const tokens = (command: string): string[] => reject<string, string[]>(isEmpty, split(' ', command))

export type Composed = {
  partial: string[]
  // true when the move can go to the server without a confirmation
  complete: boolean
}

// adds the player's choice to a partial command. the move is complete when the engine has no more parameters to
// offer, or when the player explicitly chose '' (e.g. "Skip", or "no joker") and the engine accepts the command as it is
export const compose = (state: GameState, partial: string[], choice: string): Composed => {
  const next = [...partial, ...tokens(choice)]
  const options = completions(state, next)
  return { partial: next, complete: equals([''], options) || (choice === '' && includes('', options)) }
}
