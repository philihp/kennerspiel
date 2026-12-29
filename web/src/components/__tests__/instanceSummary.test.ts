import { describe, it, expect } from '../../testHelpers'
import { configLabel, playerCount, playersLabel } from '../instanceSummary'

describe('configLabel', () => {
  it('shows the country and the length', () =>
    expect(configLabel(['CONFIG 3 ireland short', 'START 42 R G B'])).toBe('Ireland, short game'))
  it('shows a solo game', () => expect(configLabel(['CONFIG 1 france long'])).toBe('France, solo'))
  it('shows a solo variant', () =>
    expect(configLabel(['CONFIG 1 france long robbins!'])).toBe('France, solo (Robbins, aggressive)'))
  it('shows an instance with no config', () => expect(configLabel([])).toBe('Not configured'))
})

describe('playerCount', () => {
  it('counts the seats before the start', () => expect(playerCount(['CONFIG 1 france long'], 0)).toBe(0))
  it('reads the config after the start', () =>
    expect(playerCount(['CONFIG 3 france long', 'START 42 R G B'], 2)).toBe(3))
})

describe('playersLabel', () => {
  it('has a singular', () => expect(playersLabel(1)).toBe('1 player'))
  it('has a plural', () => expect(playersLabel(0)).toBe('0 players'))
})
