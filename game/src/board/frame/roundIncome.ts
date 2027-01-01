import { Cost, StateReducer } from '../../types'
import { getCost, withEachPlayer } from '../player'

export type RoundIncome = StateReducer & { income: Cost }

// each player gets these goods at the start of a round. The reducer carries the
// goods as a property, so that control() can tell the players about them before.
export const roundIncome = (income: Cost): RoundIncome => Object.assign(withEachPlayer(getCost(income)), { income })
