import { describe as d, it as test, expect } from '../../testHelpers'
import { GAME, gameRecord, toNode } from '../records'
import { CURRENT_RULES, FIRST_RULES, packageOf, parseRules, RULES_MODULE, rulesDiffer, rulesOf } from '../rules'
import { view } from '../view'
import { ALICE, gameNode } from './fixtures'

const uri = `at://${ALICE}/${GAME}/000`
const record = (value: object) => ({ uri, cid: 'cid-of-game', value })
const options = { seed: 1, seconds: 0 }

d('rules', () => {
  test('the records are com.kennerspiel.game', () => expect(GAME).toBe('com.kennerspiel.game'))
  test('the current rules are the module kennerspiel/ora', () =>
    expect(parseRules(CURRENT_RULES)?.module).toBe(RULES_MODULE))
  test('the module kennerspiel/ora is the npm package @kennerspiel/ora', () =>
    expect(packageOf({ module: 'kennerspiel/ora', version: '0.22.0' })).toBe('@kennerspiel/ora'))
  test('parseRules reads a pre-release', () =>
    expect(parseRules('kennerspiel/ora@1.2.3-beta.1')).toStrictEqual({
      module: 'kennerspiel/ora',
      version: '1.2.3-beta.1',
    }))
  test('parseRules refuses a text with no version', () => expect(parseRules('kennerspiel/ora')).toBeUndefined())
  test('parseRules refuses an npm scope', () => expect(parseRules('@kennerspiel/ora@0.22.0')).toBeUndefined())
  test('a game with no rules uses kennerspiel/ora@0.22.0', () =>
    expect(rulesOf(undefined)).toBe('kennerspiel/ora@0.22.0'))
  test('a game with no rules is different only when the site plays other rules', () =>
    expect(rulesDiffer(undefined)).toBe(FIRST_RULES !== CURRENT_RULES))
  test('a game of the current rules is not different', () => expect(rulesDiffer(CURRENT_RULES)).toBe(false))
  test('a game of other rules is different', () => expect(rulesDiffer(`${RULES_MODULE}@0.0.1`)).toBe(true))
  test('a new game record names the current rules', () =>
    expect(gameRecord('CONFIG 1 france long', 'now', CURRENT_RULES).rules).toBe(CURRENT_RULES))
  test('toNode keeps the rules of a game record', () =>
    expect(
      toNode(record({ command: 'CONFIG 1 france long', createdAt: 'now', rules: 'kennerspiel/ora@1.0.0' }))?.rules
    ).toBe('kennerspiel/ora@1.0.0'))
  test('toNode reads an old game record with no rules', () =>
    expect(toNode(record({ command: 'CONFIG 1 france long', createdAt: 'now' }))?.rules).toBeUndefined())
  test('the view tells the rules of the game and the rules of the server', () => {
    const game = { ...gameNode(ALICE, '000', 'CONFIG 1 france long'), rules: `${RULES_MODULE}@0.0.1` }
    const found = view({ [game.uri]: game }, game.uri, options)
    expect(found?.rules).toBe(`${RULES_MODULE}@0.0.1`)
    expect(found?.replayed_with).toBe(CURRENT_RULES)
    expect(found?.rules_differ).toBe(true)
  })
  test('the view gives the first rules for an old game', () => {
    const game = gameNode(ALICE, '000', 'CONFIG 1 france long')
    expect(view({ [game.uri]: game }, game.uri, options)?.rules).toBe(FIRST_RULES)
  })
})
