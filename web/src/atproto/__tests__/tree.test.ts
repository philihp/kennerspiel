import { dropLast, last, pluck } from 'ramda'
import { describe as d, it as test, expect } from '../../testHelpers'
import { Node } from '../records'
import { judge, movers } from '../thread'
import {
  acceptedReplies,
  addNodes,
  followFrom,
  lineTo,
  mainTip,
  movesAfter,
  repliesTo,
  threadsOf,
  tipsAfter,
} from '../tree'
import { CAROL, extend, playOn, started } from './fixtures'

// one game with two lines: the players made 6 moves, then went back 2 moves and made 4 other moves
const main = playOn(started(), 6, 'a')
const fork = dropLast(2, main)
// the first move of the other line must be different from the move of the main line, thus it ends the turn at once
const side = playOn(extend(fork, movers(judge(fork))[0], 'b000', 'COMMIT'), 3, 'c')
// a record that breaks the rules, as a reply to the end of the main line
const cheat = last(extend(main, CAROL, 'x000', 'COMMIT')) as Node
const tree = addNodes({}, [...main, ...side, cheat])
const threads = threadsOf(tree)
const replies = acceptedReplies(tree, threads)
const uris = (nodes: Node[]): string[] => pluck('uri', nodes)

d('tree', () => {
  test('addNodes keeps one node for each address', () =>
    expect(Object.keys(tree)).toHaveLength(main.length + (side.length - fork.length) + 1))

  d('lineTo', () => {
    test('gives the line from the first record to a node', () =>
      expect(uris(lineTo(tree, last(side)!.uri) ?? [])).toStrictEqual(uris(side)))
    test('gives undefined when a record of the line is not known', () => {
      const { [main[2].uri]: _, ...partial } = tree
      expect(lineTo(partial, last(main)!.uri)).toBeUndefined()
    })
    test('gives undefined for an address that is not known', () => expect(lineTo(tree, 'at://x/y/z')).toBeUndefined())
  })

  d('repliesTo', () => {
    test('gives the replies to a record, the oldest first', () =>
      expect(uris(repliesTo(tree, last(fork)!.uri))).toStrictEqual([main[fork.length].uri, side[fork.length].uri]))
    test('gives no replies for the end of a line', () => expect(repliesTo(tree, last(side)!.uri)).toStrictEqual([]))
  })

  d('threadsOf', () => {
    test('gives the same thread as a judge of the line', () => {
      expect(threads[last(main)!.uri]).toStrictEqual(judge(main))
      expect(threads[last(side)!.uri]).toStrictEqual(judge(side))
    })
    test('has no thread for a record that breaks the rules', () => expect(threads[cheat.uri]).toBeUndefined())
    test('has no thread for a record whose parent is not known', () => {
      const { [main[2].uri]: _, ...partial } = tree
      expect(
        pluck(
          'uri',
          Object.values(threadsOf(partial)).map((t) => last(t.nodes)!)
        )
      ).toStrictEqual(uris(main.slice(0, 2)))
    })
  })

  d('movesAfter', () => {
    test('gives only the replies that the rules accept', () => {
      expect(movesAfter(replies, last(main)!.uri)).toStrictEqual([])
      expect(uris(movesAfter(replies, last(fork)!.uri))).toHaveLength(2)
    })
  })

  d('tipsAfter', () => {
    test('gives the ends of the lines through a record, the longest line first', () =>
      expect(uris(tipsAfter(replies, threads, main[0].uri))).toStrictEqual([last(side)!.uri, last(main)!.uri]))
    test('gives nothing at the end of a line', () =>
      expect(tipsAfter(replies, threads, last(side)!.uri)).toStrictEqual([]))
  })

  d('followFrom', () => {
    const always = () => true
    test('goes along the new replies to the end of the line', () =>
      expect(followFrom(replies, always, main[fork.length].uri)?.uri).toBe(last(main)!.uri))
    test('stops before a fork', () => expect(followFrom(replies, always, main[1].uri)?.uri).toBe(last(fork)!.uri))
    test('does not go to a reply that the reader saw before', () =>
      expect(followFrom(replies, () => false, main[1].uri)).toBeUndefined())
    test('stops at the first reply that is not new', () =>
      expect(followFrom(replies, (node) => node.uri !== main[4].uri, main[1].uri)?.uri).toBe(main[3].uri))
    test('gives undefined at the end of a line', () =>
      expect(followFrom(replies, always, last(main)!.uri)).toBeUndefined())
  })

  d('mainTip', () => {
    const start = started()
    const [first] = movers(judge(start))
    // the first player has two turns in this game. Then the other player makes a move.
    const answered = playOn(start, 6, 'a')
    // the first player makes the first move again, in a new record
    const again = (rkey: string): Node[] => extend(start, first, rkey, answered[start.length].command)
    const end = (nodes: Node[]): string | undefined => {
      const known = addNodes({}, nodes)
      return mainTip(acceptedReplies(known, threadsOf(known)), start[0].uri)?.uri
    }

    test('is undefined for a record with no replies', () => expect(mainTip(replies, last(main)!.uri)).toBeUndefined())
    test('the fixture has a move of each player', () =>
      expect(new Set(pluck('did', answered.slice(start.length))).size).toBe(2))
    test('is the end of the only line', () => expect(end(answered)).toBe(last(answered)!.uri))
    test('a newer reply of the same player takes back replies that no other player answered', () => {
      const turn = answered.slice(0, start.length + 2)
      const retry = again('b000')
      expect(end([...turn, ...retry])).toBe(last(retry)!.uri)
    })
    test('a reply that a different player answered stands', () =>
      expect(end([...answered, ...again('z000')])).toBe(last(answered)!.uri))
    test('of two lines that were answered, the longest line stands', () => {
      const other = playOn(again('b000'), 8, 'c')
      expect(end([...answered, ...other])).toBe(last(other)!.uri)
    })
    test('does not go to a reply that the rules refuse', () =>
      expect(mainTip(replies, main[main.length - 2].uri)?.uri).toBe(last(main)!.uri))
  })
})
