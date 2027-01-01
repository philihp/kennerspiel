import { dropLast, last, pluck } from 'ramda'
import { describe as d, it as test, expect } from '../../testHelpers'
import { readGame } from '../game'
import { isPublicUrl } from '../guard'
import { Node, refOf } from '../records'
import { createSource } from '../source'
import { judge, movers } from '../thread'
import { acceptedReplies, addNodes, mainTip, threadsOf } from '../tree'
import { legalAfter, listing, view, View } from '../view'
import { ALICE, BOB, CAROL, extend, gameNode, lobby, playOn, started } from './fixtures'
import { fakeNetwork } from './network'

const options = { seed: 7, seconds: 1798588800 }
const uris = (nodes: { uri: string }[]): string[] => pluck('uri', nodes)
const viewOf = (nodes: Node[], uri: string, partial?: string[]): View =>
  view(addNodes({}, nodes), uri, { ...options, partial }) as View

// one game with two lines: the players made 6 moves, then went back 2 moves and made 4 other moves
const main = playOn(started(), 6, 'a')
const fork = dropLast(2, main)
const side = playOn(extend(fork, movers(judge(fork))[0], 'b000', 'COMMIT'), 3, 'c')
const cheat = last(extend(main, CAROL, 'x000', 'COMMIT')) as Node
const all = [...main, ...side, cheat]

d('view', () => {
  test('is undefined when the line to the record is not known', () =>
    expect(view(addNodes({}, main.slice(1)), last(main)!.uri, options)).toBeUndefined())

  d('of a lobby', () => {
    const [root, one] = lobby()
    test('offers the free seats', () => {
      const found = viewOf([root, one], one.uri)
      expect(found.phase).toBe('lobby')
      expect(found.config?.players).toBe(2)
      expect(found.seats).toStrictEqual([{ color: 'R', did: ALICE }])
      expect(found.lobby?.seat_commands).toStrictEqual(['SEAT G', 'SEAT B', 'SEAT W'])
      expect(found.lobby?.start_command).toBeUndefined()
      expect(found.lobby?.can_start).toStrictEqual([])
    })
    test('offers the start when all the seats are taken', () => {
      const found = viewOf(lobby(), last(lobby())!.uri)
      expect(found.lobby?.seat_commands).toStrictEqual([])
      expect(found.lobby?.start_command).toBe('START 7 R B')
      expect(found.lobby?.can_start).toStrictEqual([ALICE, BOB])
    })
    test('puts the time on the start of a variant with random draws', () => {
      const solo = extend([gameNode(ALICE, '500', 'CONFIG 1 france long robbins')], ALICE, '501', 'SEAT R')
      const found = viewOf(solo, last(solo)!.uri)
      expect(found.uses_timestamps).toBe(true)
      expect(/^START 7 R #\S+$/.test(found.lobby?.start_command ?? '')).toBe(true)
      expect(judge(extend(solo, ALICE, '502', found.lobby?.start_command ?? '')).refused).toBeUndefined()
    })
    test('names the record that the next record must reply to', () => {
      const found = viewOf(lobby(), last(lobby())!.uri)
      expect(found.root).toStrictEqual(refOf(lobby()[0]))
      expect(found.tip).toStrictEqual(refOf(last(lobby())!))
    })
  })

  d('of a game in play', () => {
    const tip = last(main) as Node
    const found = viewOf(all, tip.uri)
    test('has the state, and not the random generator', () => {
      expect(found.phase).toBe('playing')
      expect(found.state?.status).toBe('PLAYING')
      expect(Object.keys(found.state ?? {})).not.toContain('randGen')
      expect(found.commands).toHaveLength(main.length - 2)
    })
    test('names the accounts that can move', () => expect(found.movers).toStrictEqual(movers(judge(main))))
    test('gives the words that can start a command', () => {
      expect(found.partial).toStrictEqual([])
      expect(found.partial_is_complete_command).toBe(false)
      expect(found.completions).not.toHaveLength(0)
    })
    test('gives the words that can come after the first words of a command', () => {
      const [word] = found.completions ?? []
      const next = viewOf(all, tip.uri, [word])
      expect(next.partial).toStrictEqual([word])
      expect(next.completions).not.toHaveLength(0)
    })
    test('each command that it calls complete makes a record that the rules accept', () => {
      const complete = viewOf(all, tip.uri, ['COMMIT'])
      expect(complete.partial_is_complete_command).toBe(
        judge(extend(main, found.movers[0], 'z000', 'COMMIT')).refused === undefined
      )
    })
    test('does not show a reply that the rules refuse', () => expect(found.replies).toStrictEqual([]))
  })

  d('of a record before the end', () => {
    const found = viewOf(all, last(fork)!.uri)
    test('shows the state at that record', () => expect(found.commands).toHaveLength(fork.length - 2))
    test('shows the replies of the two lines', () =>
      expect(uris(found.replies)).toStrictEqual([main[fork.length].uri, side[fork.length].uri]))
    test('shows the ends of the lines, the longest line first', () => {
      expect(uris(found.tips)).toStrictEqual([last(side)!.uri, last(main)!.uri])
      expect(pluck('records_later', found.tips)).toStrictEqual([4, 2])
    })
  })

  d('with follow', () => {
    const found = view(addNodes({}, all), main[2].uri, { ...options, follow: 'replies' }) as View
    test('goes to the end of the longest line', () => {
      expect(found.uri).toBe(last(side)!.uri)
      expect(found.tip).toStrictEqual(refOf(last(side)!))
      expect(found.tips).toStrictEqual([])
    })
    test('names the record before the end, for a step back', () =>
      expect(found.parent).toStrictEqual(refOf(side[side.length - 2])))
    test('stays at a record that has no replies', () =>
      expect(view(addNodes({}, main), last(main)!.uri, { ...options, follow: 'replies' })?.uri).toBe(last(main)!.uri))
  })

  test('with follow of the game, goes to the end of the main line from any record of the game', () => {
    const tree = addNodes({}, all)
    const fromSide = view(tree, last(side)!.uri, { ...options, follow: 'game' })
    const fromRoot = view(tree, main[0].uri, { ...options, follow: 'game' })
    expect(fromSide?.uri).toBe(fromRoot?.uri)
    expect(fromRoot?.tips).toStrictEqual([])
  })

  test('the first record has no record before it', () => expect(viewOf(lobby(), lobby()[0].uri).parent).toBeUndefined())

  test('names the color of the player whose turn it is', () => {
    const found = viewOf(main, last(main)!.uri)
    const [mover] = found.movers
    expect(found.seats.find(({ did }) => did === mover)?.color).toBe(found.active_color)
    expect(viewOf(lobby(), lobby()[0].uri).active_color).toBeUndefined()
  })

  test('of a record that the rules refuse shows the game before that record, and the reason', () => {
    const found = viewOf(all, cheat.uri)
    expect(found.tip).toStrictEqual(refOf(last(main)!))
    expect(found.refused?.uri).toBe(cheat.uri)
    expect(found.refused?.reason).toBe('It is not the turn of this player.')
  })
})

d('legalAfter', () => {
  const found = viewOf(main, last(main)!.uri)
  test('gives the same words as the view, with no tree', () => {
    const { partial, partial_is_complete_command, completions, completions_left_out } = found
    expect(legalAfter(found.commands, [])).toStrictEqual({
      partial,
      partial_is_complete_command,
      completions,
      completions_left_out,
    })
  })
  test('gives the words after the first words of a command', () => {
    const [word] = found.completions ?? []
    expect(legalAfter(found.commands, [word])?.completions).toStrictEqual(
      viewOf(main, last(main)!.uri, [word]).completions
    )
  })
  test('is undefined for commands that are not a game that started', () => {
    expect(legalAfter(['CONFIG 2 france long'], [])).toBeUndefined()
    expect(legalAfter(['nonsense'], [])).toBeUndefined()
    expect(legalAfter([], [])).toBeUndefined()
  })
})

d('listing', () => {
  const tree = addNodes({}, all)
  const end = mainTip(acceptedReplies(tree, threadsOf(tree)), main[0].uri) as Node
  const line = end.uri === last(side)!.uri ? side : main
  test('is the game at the end of its main line', () => {
    const found = listing(tree, main[1].uri, ALICE, options)
    expect(found?.instance_id).toBe(main[0].uri)
    expect(found?.tip).toBe(last(line)!.uri)
    expect(found?.status).toBe('PLAYING')
    expect(found?.move_count).toBe(line.length - 2)
    expect(found?.updated_at).toBe(last(line)!.createdAt)
  })
  test('names the seats of the account with the names of the website', () => {
    expect(listing(tree, main[1].uri, ALICE, options)?.my_colors).toStrictEqual(['red'])
    expect(listing(tree, main[1].uri, BOB, options)?.my_colors).toStrictEqual(['blue'])
    expect(listing(tree, main[1].uri, CAROL, options)?.my_colors).toStrictEqual([])
  })
  test('says whose turn it is', () => {
    const [mover] = movers(judge(line))
    const other = mover === ALICE ? BOB : ALICE
    expect(listing(tree, main[1].uri, mover, options)?.my_turn).toBe(true)
    expect(listing(tree, main[1].uri, other, options)?.my_turn).toBe(false)
    expect(listing(tree, main[1].uri, ALICE, options)?.active_color).toBe(mover === ALICE ? 'red' : 'blue')
  })
  test('a game that did not start is in SETUP', () => {
    const found = listing(addNodes({}, lobby()), lobby()[0].uri, ALICE, options)
    expect(found?.status).toBe('SETUP')
    expect(found?.my_turn).toBe(false)
    expect(found?.active_color).toBeUndefined()
  })
  test('is undefined when the record is not known', () =>
    expect(listing(tree, 'at://x/y/z', ALICE, options)).toBeUndefined())
})

d('readGame', () => {
  test('finds the two lines of a game from one record, with the index', async () => {
    const source = createSource(fakeNetwork(all))
    const links = async () => uris(all.slice(1))
    const tree = await readGame(source, links)(last(main)!.uri)
    expect(new Set(Object.keys(tree))).toStrictEqual(new Set(uris(all)))
  })
  test('with no index, finds the records of the accounts on the line', async () => {
    const tree = await readGame(createSource(fakeNetwork(all)))(last(main)!.uri)
    expect(new Set(Object.keys(tree))).toStrictEqual(new Set(uris([...main, ...side])))
  })
  test('reads the game also when the index fails', async () => {
    const links = () => Promise.reject(new Error('503'))
    const tree = await readGame(createSource(fakeNetwork(main)), links)(last(main)!.uri)
    expect(new Set(Object.keys(tree))).toStrictEqual(new Set(uris(main)))
  })
  test('fails when the record is not on the network', async () => {
    const failed = await readGame(createSource(fakeNetwork(main.slice(1))))(last(main)!.uri).catch(() => 'failed')
    expect(failed).toBe('failed')
  })
})

d('isPublicUrl', () => {
  test('accepts an HTTPS address with a domain name', () => {
    expect(isPublicUrl('https://plc.directory/did:plc:abc')).toBe(true)
    expect(isPublicUrl('https://pds.example.com/xrpc/com.atproto.repo.getRecord?repo=x')).toBe(true)
  })
  test('refuses HTTP', () => expect(isPublicUrl('http://pds.example.com/xrpc')).toBe(false))
  test('refuses an IP address', () => {
    expect(isPublicUrl('https://169.254.169.254/latest')).toBe(false)
    expect(isPublicUrl('https://[::1]/xrpc')).toBe(false)
  })
  test('refuses a name of the local network', () => {
    expect(isPublicUrl('https://localhost/xrpc')).toBe(false)
    expect(isPublicUrl('https://db.internal/xrpc')).toBe(false)
    expect(isPublicUrl('https://printer.local/xrpc')).toBe(false)
  })
  test('refuses a port and credentials', () => {
    expect(isPublicUrl('https://pds.example.com:8443/xrpc')).toBe(false)
    expect(isPublicUrl('https://user:pass@pds.example.com/xrpc')).toBe(false)
  })
  test('refuses text that is not an address', () => expect(isPublicUrl('pds.example.com')).toBe(false))
})
