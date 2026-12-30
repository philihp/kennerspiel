import { last, map, pluck } from 'ramda'
import { describe as d, it as test, expect } from '../../../testHelpers'
import { BOB, extend, gameNode, lobby } from '../../../atproto/__tests__/fixtures'
import { gamesOf } from '../yourGames'

// the records in the repo of bob: one game that bob made, and the reply of bob to the game of alice
const theirs = lobby()
const mine = gameNode(BOB, '900', 'CONFIG 1 france long')
const myMoves = extend(extend([mine], BOB, '901', 'SEAT R'), BOB, '902', 'START 1 R').slice(1)
const seatOfBob = last(theirs)!

d('gamesOf', () => {
  test('gives one entry for each game', () =>
    expect(pluck('root', gamesOf([mine, ...myMoves, seatOfBob]))).toStrictEqual([mine.uri, theirs[0].uri]))
  test('each entry has the newest record of the account in the game', () =>
    expect(map(({ latest }) => latest.uri, gamesOf([mine, ...myMoves, seatOfBob]))).toStrictEqual([
      last(myMoves)!.uri,
      seatOfBob.uri,
    ]))
  test('a game with no reply of the account has its first record', () =>
    expect(gamesOf([mine])).toStrictEqual([{ root: mine.uri, latest: mine }]))
  test('no records give no games', () => expect(gamesOf([])).toStrictEqual([]))
})
