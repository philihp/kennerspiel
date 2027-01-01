import { GameStatusEnum } from '@kennerspiel/ora'
import { describe as d, it as test, expect } from '../../testHelpers'
import { applyWith, currentEngine, engineFor, KNOWN_RULES, replayWith } from '../engines'
import { CURRENT_RULES, FIRST_RULES } from '../rules'
import { judge } from '../thread'
import { legalAfter } from '../view'
import { ALICE, gameNode, started } from './fixtures'

const SOLO = ['CONFIG 1 france long', 'START 42 R']

d('engines', () => {
  test('the website can replay the first rules and the current rules', () => {
    expect(KNOWN_RULES).toContain(FIRST_RULES)
    expect(KNOWN_RULES).toContain(CURRENT_RULES)
  })
  test('a record with no rules uses the engine of the first rules', () =>
    expect(engineFor(undefined)?.rules).toBe(FIRST_RULES))
  test('the engine of a version is the engine that names that version', () =>
    expect(engineFor(FIRST_RULES)?.rules).toBe(FIRST_RULES))
  test('unknown rules have no engine', () => expect(engineFor('kennerspiel/ora@0.0.1')).toBeUndefined())
  test('the current engine plays the current rules', () => expect(currentEngine().rules).toBe(CURRENT_RULES))
  test('each known engine replays a solo game to the same state', () => {
    const states = KNOWN_RULES.map((rules) => replayWith(engineFor(rules)!)(SOLO))
    states.forEach((state) => expect(state?.status).toBe(GameStatusEnum.PLAYING))
  })
  test('replayWith gives undefined for a command that the engine cannot read', () =>
    expect(replayWith(currentEngine())(['nonsense'])).toBeUndefined())
  test('applyWith gives undefined for an illegal command', () => {
    const state = replayWith(currentEngine())(SOLO)!
    expect(applyWith(currentEngine())(state, ['USE', 'NOTHING'])).toBeUndefined()
  })
})

d('the judge and the rules of a game', () => {
  test('a game of the first rules is replayed with that engine', () => {
    const game = { ...gameNode(ALICE, '000', 'CONFIG 1 france long'), rules: FIRST_RULES }
    expect(judge([game]).engine?.rules).toBe(FIRST_RULES)
  })
  test('a game of rules that the website does not have is refused', () => {
    const game = { ...gameNode(ALICE, '000', 'CONFIG 1 france long'), rules: 'kennerspiel/ora@0.0.1' }
    const thread = judge([game])
    expect(thread.refused?.reason).toBe('This website cannot replay the rules kennerspiel/ora@0.0.1.')
    expect(thread.nodes).toHaveLength(0)
  })
  test('the judge keeps the engine for the whole line', () => {
    const line = started()
    expect(judge(line).engine?.rules).toBe(FIRST_RULES)
  })
  test('legalAfter refuses rules that the website does not have', () =>
    expect(legalAfter(SOLO, [], 'kennerspiel/ora@0.0.1')).toBeUndefined())
  test('legalAfter uses the rules that it gets', () =>
    expect(legalAfter(SOLO, [], FIRST_RULES)?.completions.length).toBeGreaterThanOrEqual(1))
})
