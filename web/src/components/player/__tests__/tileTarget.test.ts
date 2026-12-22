import { describe as d, it as test, expect } from '../../../testHelpers'
import { tileTarget } from '../tileTarget'

// completions from game c857db26, white to move: BUILD F05
const buildSpots = ['1 0', '2 0', '2 2', '3 2', '4 2']
// completions from game c857db26, red to move: WORK_CONTRACT
const workContract = ['G06', 'LW1', 'F03', 'G18', 'G12', 'LB1', 'G07', 'G13', 'LG1', 'G02', 'F05', 'F04']
// a bonus round: USE lists the buildings of every player, so the Prior can go anywhere
const bonusUse = ['F03', 'F04', 'F05', 'G01', 'G02', 'G07', 'G12', 'G13']

d('tileTarget', () => {
  test('build spot on the board of the active player', () => expect(tileTarget(true, buildSpots)('1 0')).toBe('1 0'))

  test('no build spot on the board of another player', () =>
    expect(tileTarget(false, buildSpots)('1 0')).toBeUndefined())

  test('work contract: building of another player is a target', () =>
    expect(tileTarget(false, workContract)('3 0', 'G12')).toBe('G12'))

  test('work contract: tile without a listed building is not a target', () =>
    expect(tileTarget(false, workContract)('0 0', 'LMO')).toBeUndefined())

  test('bonus round Prior: building of another player is a target', () =>
    expect(tileTarget(false, bonusUse)('4 2', 'F04')).toBe('F04'))

  test('bonus round Prior: own building is a target', () =>
    expect(tileTarget(true, bonusUse)('1 2', 'F03')).toBe('F03'))

  test('empty tile on another board is not a target', () => expect(tileTarget(false, bonusUse)('2 2')).toBeUndefined())
})
