import { registerHooks } from 'node:module'
import { describe as d, it as test, expect } from '../../../testHelpers'
import { map } from 'ramda'

// Node cannot load CSS modules, so give an empty module for each one.
registerHooks({
  load: (url, context, nextLoad) =>
    url.endsWith('.css')
      ? { format: 'module', source: 'export default {}', shortCircuit: true }
      : nextLoad(url, context),
})

const { innCoins } = await import('../inn')

d('innCoins', () => {
  test('gives 1 coin for each flour', () => expect(map(innCoins, ['Fl', 'FlFl', 'FlFlGn'])).toStrictEqual([1, 2, 3]))

  test('sells one wine for 6 coins, and more wine as food', () =>
    expect(map(innCoins, ['Wn', 'FlWn', 'WnWn'])).toStrictEqual([6, 7, 7]))

  test('counts a maximum of 7 food', () => expect(map(innCoins, ['MtMt', 'MtMtWn'])).toStrictEqual([7, 13]))
})
