import { describe as d, it as test, expect } from '../../testHelpers'
import {
  configCommand,
  configOf,
  hasStarted,
  isLegalSetup,
  lobbyView,
  mayEdit,
  mergeSetup,
  reseated,
  startCommand,
  started,
} from '../lobby'

const red = { profile_id: 'ann', color: 'red' as const }
const green = { profile_id: 'bob', color: 'green' as const }

d('configCommand', () => {
  test('solo', () => expect(configCommand(1, { country: 'france', length: 'long' })).toBe('CONFIG 1 france long'))
  test('solo is always long', () =>
    expect(configCommand(1, { country: 'france', length: 'short' })).toBe('CONFIG 1 france long'))
  test('solo variant', () =>
    expect(configCommand(1, { country: 'france', length: 'long', variant: 'robbins!' })).toBe(
      'CONFIG 1 france long robbins!'
    ))
  test('no variant with more players', () =>
    expect(configCommand(2, { country: 'france', length: 'short', variant: 'robbins' })).toBe('CONFIG 2 france short'))
  test('no seats is one player', () =>
    expect(configCommand(0, { country: 'france', length: 'long' })).toBe('CONFIG 1 france long'))
})

d('configOf', () => {
  test('reads the config', () =>
    expect(configOf(['CONFIG 1 france long robbins'])).toStrictEqual({
      players: 1,
      country: 'france',
      length: 'long',
      variant: 'robbins',
    }))
  test('no commands', () => expect(configOf([])).toBeUndefined())
})

d('mergeSetup', () => {
  test('keeps what the caller did not change', () =>
    expect(mergeSetup(['CONFIG 2 france short'], {})).toMatchObject({ country: 'france', length: 'short' }))
  test('changes the length', () =>
    expect(mergeSetup(['CONFIG 2 france short'], { length: 'long' })).toMatchObject({ length: 'long' }))
  test('keeps the variant', () => expect(mergeSetup(['CONFIG 1 france long robbins'], {}).variant).toBe('robbins'))
  test('a new mode removes the variant', () =>
    expect(mergeSetup(['CONFIG 1 france long robbins'], { length: 'long' }).variant).toBeUndefined())
  test('an empty lobby gets the default', () =>
    expect(mergeSetup([], {})).toMatchObject({ country: 'france', length: 'long' }))
})

d('isLegalSetup', () => {
  test('france', () => expect(isLegalSetup(2, { country: 'france', length: 'long' })).toBe(true))
  test('too many players', () => expect(isLegalSetup(5, { country: 'france', length: 'long' })).toBe(false))
})

d('reseated', () => {
  test('sets the number of players', () =>
    expect(reseated(['CONFIG 1 france long'], 3)).toStrictEqual(['CONFIG 3 france long']))
  test('removes the solo variant', () =>
    expect(reseated(['CONFIG 1 france long robbins'], 2)).toStrictEqual(['CONFIG 2 france long']))
  test('does not change a game that started', () =>
    expect(reseated(['CONFIG 1 france long', 'START 1 R'], 2)).toStrictEqual(['CONFIG 1 france long', 'START 1 R']))
  test('does not change a lobby without a config', () => expect(reseated([], 2)).toStrictEqual([]))
})

d('start', () => {
  test('lists the colours of the seats', () =>
    expect(startCommand(['CONFIG 2 france long'], [red, green], 42, 1794384781)).toBe('START 42 R G'))
  test('stamps the robbins variants', () =>
    expect(startCommand(['CONFIG 1 france long robbins'], [red], 42, 1794384781)).toBe(
      'START 42 R #2026-11-11T08:13:01Z'
    ))
  test('gives the commands of the started game', () =>
    expect(started(['CONFIG 2 france long'], [red, green], 42, 0)).toStrictEqual([
      'CONFIG 2 france long',
      'START 42 R G',
    ]))
  test('refuses a start that the engine refuses', () =>
    expect(started(['CONFIG 2 france long'], [red], 42, 0)).toBeUndefined())
  test('hasStarted', () => {
    expect(hasStarted(['CONFIG 2 france long'])).toBe(false)
    expect(hasStarted(['CONFIG 2 france long', 'START 42 R G'])).toBe(true)
  })
})

d('mayEdit', () => {
  test('the owner', () => expect(mayEdit('ann', 'ann', [])).toBe(true))
  test('a player with a seat', () => expect(mayEdit('bob', 'ann', [red, green])).toBe(true))
  test('a stranger', () => expect(mayEdit('eve', 'ann', [red, green])).toBe(false))
})

d('lobbyView', () => {
  const view = lobbyView({
    instanceId: 'i1',
    ownerId: 'ann',
    commands: ['CONFIG 2 france long'],
    seats: [red, green],
    userId: 'bob',
  })
  test('says who the caller is', () =>
    expect(view).toMatchObject({ instance_id: 'i1', status: 'SETUP', is_owner: false, my_colors: ['green'] }))
  test('lists the seats', () =>
    expect(view.seats).toStrictEqual([
      { color: 'red', is_me: false },
      { color: 'green', is_me: true },
    ]))
  test('lists the free colours', () => expect(view.free_colors).toStrictEqual(['blue', 'white']))
  test('can start when the config agrees with the seats', () => expect(view.can_start).toBe(true))
  test('a stranger cannot start', () =>
    expect(
      lobbyView({ instanceId: 'i1', ownerId: 'ann', commands: ['CONFIG 1 france long'], seats: [red], userId: 'eve' })
        .can_start
    ).toBe(false))
})
