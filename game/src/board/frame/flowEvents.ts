import { chain, find } from 'ramda'
import { Cost, FlowEvent, StateReducer } from '../../types'
import { introduceSettlements } from '../settlements'
import { allPriorsComeBack } from './allPriorsComeBack'
import { returnClergyIfPlaced } from './returnClergyIfPlaced'
import { rollProductionWheel } from './robbins'
import { rotateRondel, rotateRondelWithExpire } from './rotateRondel'
import { RoundIncome } from './roundIncome'

const EVENTS = new Map<StateReducer, FlowEvent>([
  [rotateRondel, 'wheel'],
  [rotateRondelWithExpire, 'wheel'],
  [rollProductionWheel, 'roll'],
  [returnClergyIfPlaced, 'clergy'],
  [allPriorsComeBack, 'priors'],
  [introduceSettlements, 'settlements'],
])

const isNeutralBuild = (f: StateReducer): boolean => 'neutralBuild' in f

const isRoundIncome = (f: StateReducer): f is RoundIncome => 'income' in f

// what the upkeep of a frame does, in the order that it occurs
export const upkeepEvents = (upkeep: StateReducer[] = []): FlowEvent[] =>
  chain((f) => (isNeutralBuild(f) ? ['neutral'] : EVENTS.has(f) ? [EVENTS.get(f)!] : []), upkeep)

// the goods that each player gets in the upkeep of a frame
export const upkeepIncome = (upkeep: StateReducer[] = []): Cost | undefined => find(isRoundIncome, upkeep)?.income
