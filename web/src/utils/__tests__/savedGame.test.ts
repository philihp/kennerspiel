import { describe as d, it as test, expect } from '../../testHelpers'
import { replay } from '@/mcp/engine'
import { loadGame, savedGameName, saveGame } from '../savedGame'

const twoPlayers = [
  'CONFIG 2 france long',
  'START 98369 R W',
  'BUILD G07 3 0',
  'USE G07 Pt',
  'COMMIT',
  'FELL_TREES 2 0',
  'COMMIT',
]

const robbins = [
  'CONFIG 1 france long robbins',
  'START 69979 W #2026-11-11T08:13:01Z',
  'USE LW1 #2026-11-11T08:13:09Z a good move',
  'COMMIT #2026-11-11T08:14:00Z',
]

d('saveGame', () => {
  test('writes one command on each line', () =>
    expect(saveGame(['CONFIG 1 france long', 'START 1 R'])).toBe('CONFIG 1 france long\nSTART 1 R\n'))
  test('names the file for the instance and the number of commands', () =>
    expect(savedGameName('abc', twoPlayers)).toBe('kennerspiel-abc-7.txt'))
})

d('loadGame', () => {
  test('gets back the same commands and the same state', () => {
    const { game } = loadGame(saveGame(twoPlayers))
    expect(game?.commands).toStrictEqual(twoPlayers)
    expect(replay(game?.commands ?? [])).toStrictEqual(replay(twoPlayers))
    expect(replay(twoPlayers)).toBeDefined()
  })

  test('gives a seat for each player', () =>
    expect([...(loadGame(saveGame(twoPlayers)).game?.colors ?? [])].sort()).toStrictEqual(['red', 'white']))

  test('keeps the timestamps and the notes', () =>
    expect(loadGame(saveGame(robbins)).game?.commands).toStrictEqual(robbins))

  test('gives no seat to the neutral player of a solo game', () =>
    expect(loadGame(saveGame(robbins)).game?.colors).toStrictEqual(['white']))

  test('accepts empty lines, comment lines, extra spaces and Windows line ends', () =>
    expect(loadGame('# my game\r\n\r\n  CONFIG 2  france long\r\nSTART 98369 R W \r\n').game?.commands).toStrictEqual([
      'CONFIG 2 france long',
      'START 98369 R W',
    ]))

  test('refuses text that is not a game', () => {
    expect(loadGame('').error).toBeDefined()
    expect(loadGame('hello').error).toBeDefined()
    expect(loadGame('CONFIG 2 france long').error).toBeDefined()
  })

  test('names the first illegal command', () => {
    const illegal = [...twoPlayers.slice(0, 3), 'BUILD G07 3 0', 'COMMIT']
    expect(loadGame(saveGame(illegal)).error).toBe('Command 4 is not legal: BUILD G07 3 0')
    expect(loadGame(saveGame([...twoPlayers, 'DANCE'])).error).toBe('Command 8 is not legal: DANCE')
  })

  test('refuses a START that does not agree with the number of players', () => {
    expect(loadGame('CONFIG 2 france long\nSTART 1 R').error).toBeDefined()
    expect(loadGame('CONFIG 2 france long\nSTART 1 R R').error).toBeDefined()
    expect(loadGame('CONFIG 2 france long\nSTART 1 R X').error).toBeDefined()
  })
})
