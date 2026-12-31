import { describe as d, it as test, expect } from '../../testHelpers'
import { GAME, gameRecord, toNode } from '../records'
import { CURRENT_RULES, ENGINE_PACKAGE, parseRules, rulesDiffer } from '../rules'
import { view } from '../view'
import { ALICE, gameNode } from './fixtures'

const uri = `at://${ALICE}/${GAME}/000`
const record = (value: object) => ({ uri, cid: 'cid-of-game', value })
const options = { seed: 1, seconds: 0 }

d('rules', () => {
  test('the current rules name the engine package and its version', () =>
    expect(parseRules(CURRENT_RULES)?.name).toBe(ENGINE_PACKAGE))
  test('parseRules reads a scoped package and a pre-release', () =>
    expect(parseRules('@kennerspiel/rules@1.2.3-beta.1')).toStrictEqual({
      name: '@kennerspiel/rules',
      version: '1.2.3-beta.1',
    }))
  test('parseRules refuses a text with no version', () => expect(parseRules('hathora-et-labora-game')).toBeUndefined())
  test('a game with no rules is not different', () => expect(rulesDiffer(undefined)).toBe(false))
  test('a game of the current rules is not different', () => expect(rulesDiffer(CURRENT_RULES)).toBe(false))
  test('a game of other rules is different', () => expect(rulesDiffer(`${ENGINE_PACKAGE}@0.0.1`)).toBe(true))
  test('a new game record names the current rules', () =>
    expect(gameRecord('CONFIG 1 france long', 'now', CURRENT_RULES).rules).toBe(CURRENT_RULES))
  test('toNode keeps the rules of a game record', () =>
    expect(toNode(record({ command: 'CONFIG 1 france long', createdAt: 'now', rules: 'x@1.0.0' }))?.rules).toBe(
      'x@1.0.0'
    ))
  test('toNode reads an old game record with no rules', () =>
    expect(toNode(record({ command: 'CONFIG 1 france long', createdAt: 'now' }))?.rules).toBeUndefined())
  test('the view tells the rules of the game and the rules of the server', () => {
    const game = { ...gameNode(ALICE, '000', 'CONFIG 1 france long'), rules: `${ENGINE_PACKAGE}@0.0.1` }
    const found = view({ [game.uri]: game }, game.uri, options)
    expect(found?.rules).toBe(`${ENGINE_PACKAGE}@0.0.1`)
    expect(found?.replayed_with).toBe(CURRENT_RULES)
    expect(found?.rules_differ).toBe(true)
  })
})
