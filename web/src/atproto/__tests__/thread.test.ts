import { GameStatusEnum } from '@kennerspiel/ora'
import { dropLast, last, map, pluck, prop } from 'ramda'
import { describe as d, it as test, expect } from '../../testHelpers'
import { Engine, engineFor, replayWith } from '../engines'
import { Node } from '../records'
import { canMove, canStart, freeColors, judge, movers, phaseOf, seatLine, startLine } from '../thread'
import { ALICE, BOB, CAROL, extend, gameNode, lobby, playOn, reply, someMove, started } from './fixtures'

// the fixture game records name no rules, thus the engine of the first rules replays them
const replayFirst = replayWith(engineFor() as Engine)

const reason = (nodes: Node[]): string | undefined => judge(nodes).refused?.reason

d('judge', () => {
  d('the first record', () => {
    test('a CONFIG command opens a lobby', () => {
      const thread = judge([gameNode(ALICE, '000', 'CONFIG 3 france short')])
      expect(phaseOf(thread)).toBe('lobby')
      expect(thread.commands).toStrictEqual(['CONFIG 3 france short'])
      expect(freeColors(thread)).toStrictEqual(['R', 'G', 'B', 'W'])
    })
    test('refuses a command that is not CONFIG', () =>
      expect(reason([gameNode(ALICE, '000', 'START 1 R')])).toBe('The first record must have a legal CONFIG command.'))
    test('refuses a CONFIG that the engine does not know', () =>
      expect(reason([gameNode(ALICE, '000', 'CONFIG 9 france long')])).toBe(
        'The first record must have a legal CONFIG command.'
      ))
    test('refuses a reply', () => {
      const [root, seat] = lobby()
      expect(reason([seat, root])).toBe('The first record of a game cannot be a reply.')
    })
  })

  d('seats', () => {
    test('each reply takes a seat, in sequence', () => {
      const thread = judge(lobby())
      expect(thread.seats).toStrictEqual([
        { color: 'R', did: ALICE },
        { color: 'B', did: BOB },
      ])
      expect(thread.refused).toBeUndefined()
    })
    test('the account that made the game has no seat until it replies', () =>
      expect(judge([gameNode(ALICE, '000', 'CONFIG 2 france long')]).seats).toStrictEqual([]))
    test('one account can take two seats', () => {
      const root = gameNode(ALICE, '000', 'CONFIG 2 france long')
      const line = extend(extend([root], ALICE, '001', 'SEAT R'), ALICE, '002', 'SEAT G')
      expect(pluck('did', judge(line).seats)).toStrictEqual([ALICE, ALICE])
    })
    test('refuses a color that is taken', () =>
      expect(reason(extend(dropLast(1, lobby()), BOB, '002', 'SEAT R'))).toBe('This color is taken.'))
    test('refuses a seat when all are taken', () =>
      expect(reason(extend(lobby(), CAROL, '003', 'SEAT G'))).toBe('All the seats are taken.'))
    test('refuses a color that is not a color', () =>
      expect(reason(extend(dropLast(1, lobby()), BOB, '002', 'SEAT X'))).toBe(
        'A seat is one of: SEAT R, SEAT G, SEAT B, SEAT W.'
      ))
    test('refuses a move before the start', () =>
      expect(reason(extend(lobby(), ALICE, '003', 'COMMIT'))).toBe(
        'Before the start, a reply must take a seat or start the game.'
      ))
    test('keeps the accepted records and stops at the refused record', () => {
      const line = extend(extend(lobby(), CAROL, '003', 'SEAT G'), ALICE, '004', startLine(judge(lobby()), 1))
      const thread = judge(line)
      expect(thread.nodes).toHaveLength(3)
      expect(thread.refused?.node.did).toBe(CAROL)
    })
  })

  d('the start', () => {
    test('a player with a seat starts the game', () => {
      const thread = judge(started())
      expect(phaseOf(thread)).toBe('playing')
      expect(thread.commands).toStrictEqual(['CONFIG 2 france long', 'START 42 R B'])
      expect(thread.state).toStrictEqual(replayFirst(thread.commands))
    })
    test('canStart is for the players with a seat, when the seats are full', () => {
      expect(canStart(judge(lobby()), BOB)).toBe(true)
      expect(canStart(judge(lobby()), CAROL)).toBe(false)
      expect(canStart(judge(dropLast(1, lobby())), ALICE)).toBe(false)
    })
    test('refuses a start by an account with no seat', () =>
      expect(reason(extend(lobby(), CAROL, '003', 'START 42 R B'))).toBe(
        'Only a player with a seat can start the game.'
      ))
    test('refuses a start before the seats are full', () =>
      expect(reason(extend(dropLast(1, lobby()), ALICE, '002', 'START 42 R'))).toBe(
        'The game can start when all the seats are taken.'
      ))
    test('refuses a start with other colors', () =>
      expect(reason(extend(lobby(), ALICE, '003', 'START 42 B R'))).toBe(
        'START must name the colors of the seats, in the sequence that they were taken.'
      ))
    test('refuses a start with no seed', () =>
      expect(reason(extend(lobby(), ALICE, '003', 'START R B'))).toBe('START must have a seed.'))
  })

  d('moves', () => {
    test('the active player moves', () => {
      const line = playOn(started(), 12)
      const thread = judge(line)
      expect(thread.refused).toBeUndefined()
      expect(thread.nodes).toHaveLength(line.length)
      expect(thread.commands).toStrictEqual([
        'CONFIG 2 france long',
        'START 42 R B',
        ...map(prop('command'), line.slice(4)),
      ])
      expect(thread.state).toStrictEqual(replayFirst(thread.commands))
      expect(thread.state?.status).toBe(GameStatusEnum.PLAYING)
    })
    test('both players get a turn', () => expect(new Set(pluck('did', playOn(started(), 12).slice(4))).size).toBe(2))
    test('refuses a move by the player who is not active', () => {
      const thread = judge(started())
      const other = movers(thread)[0] === ALICE ? BOB : ALICE
      expect(canMove(thread, other)).toBe(false)
      expect(reason(extend(started(), other, '004', someMove(thread.state!)))).toBe(
        'It is not the turn of this player.'
      )
    })
    test('refuses a move by an account with no seat', () =>
      expect(reason(extend(started(), CAROL, '004', someMove(judge(started()).state!)))).toBe(
        'It is not the turn of this player.'
      ))
    test('refuses a command that the engine does not know', () =>
      expect(reason(extend(started(), movers(judge(started()))[0], '004', 'DANCE'))).toBe(
        'The game engine refused this command.'
      ))
    test('refuses a second start', () =>
      expect(reason(extend(started(), ALICE, '004', 'START 7 R B'))).toBe('The game has started.'))
    test('refuses a command that is not complete', () => {
      const thread = judge(started())
      const move = someMove(thread.state!).split(' ')
      expect(move.length).toBeGreaterThanOrEqual(2)
      const short = extend(started(), movers(thread)[0], '004', dropLast(1, move).join(' '))
      expect(['This command is not complete.', 'The game engine refused this command.']).toContain(reason(short))
    })
  })

  d('links', () => {
    test('refuses a reply to another record', () => {
      const line = playOn(started(), 2)
      const stray = reply(dropLast(1, line), last(line)!.did, 'zzz', last(line)!.command)
      expect(reason([...line, stray])).toBe('The reply does not point to this line of the game.')
    })
    test('refuses a reply when the parent changed after it', () => {
      const [root, seat, ...rest] = lobby()
      const changed = { ...seat, cid: 'another-cid' }
      expect(reason([root, changed, ...rest])).toBe('The reply does not point to this line of the game.')
    })
    test('refuses a reply that points to another game', () => {
      const other = gameNode(BOB, '999', 'CONFIG 2 france long')
      const seat = reply([other], BOB, '001', 'SEAT R')
      expect(reason([gameNode(ALICE, '000', 'CONFIG 2 france long'), seat])).toBe(
        'The reply does not point to this line of the game.'
      )
    })
  })

  d('the solo game', () => {
    const solo = (config: string): Node[] =>
      extend([gameNode(ALICE, '000', config)], ALICE, '001', seatLine('R' as never))
    test('the one player makes all the moves', () => {
      const line = solo('CONFIG 1 france long')
      const thread = judge(playOn(extend(line, ALICE, '002', startLine(judge(line), 7)), 30))
      expect(thread.refused).toBeUndefined()
      expect(thread.commands).toHaveLength(32)
    })
    test('a variant with random draws refuses a command with no timestamp', () => {
      const line = solo('CONFIG 1 france long robbins')
      expect(reason(extend(line, ALICE, '002', 'START 7 R'))).toBe('In this variant, a command must have a timestamp.')
      const ok = extend(line, ALICE, '002', 'START 7 R #2026-12-30T00:00:00Z')
      expect(phaseOf(judge(ok))).toBe('playing')
      expect(reason(extend(ok, ALICE, '003', 'COMMIT'))).toBe('In this variant, a command must have a timestamp.')
    })
  })
})
