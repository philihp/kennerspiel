import { describe, it, expect } from '../../testHelpers'
import { initialState } from '../../state'
import { reducer } from '../../reducer'
import { GameState, Rondel } from '../../types'
import { complete, loamyLandscape } from '../loamyLandscape'

const start = (config: string): GameState =>
  [config, 'START 42 R G B'].map((c) => c.split(' ')).reduce((s, c) => reducer(s, c)!, initialState)

const rondel: Rondel = {
  pointingBefore: 5,
  joker: 3,
  sheep: 4,
  grain: 5,
  clay: 5,
  wood: 0,
}
const s0: GameState = { ...start('CONFIG 3 france long'), rondel }
const goods = ({ players }: GameState, before: GameState = s0) =>
  (['sheep', 'grain', 'clay'] as const).map((g) => players![0][g] - before.players![0][g])

describe('buildings/loamyLandscape', () => {
  describe('use', () => {
    it('takes sheep from the position that the sheep token got in the switch', () => {
      const s1 = loamyLandscape('ShWo', 'Sh')(s0)!
      expect(goods(s1)).toStrictEqual([6, 0, 0])
      // sheep goes to zero, and wood stays where sheep was
      expect(s1.rondel).toStrictEqual({ ...rondel, sheep: 5, wood: 4 })
    })
    it('takes grain', () => {
      const s1 = loamyLandscape('WoGn', 'Gn')(s0)!
      expect(goods(s1)).toStrictEqual([0, 6, 0])
      expect(s1.rondel).toStrictEqual({ ...rondel, grain: 5, wood: 5 })
    })
    it('takes clay', () => {
      const s1 = loamyLandscape('ClWo', 'Cl')(s0)!
      expect(goods(s1)).toStrictEqual([0, 0, 6])
      expect(s1.rondel).toStrictEqual({ ...rondel, clay: 5, wood: 5 })
    })
    it('can switch the joker and then take with the joker', () => {
      const s1 = loamyLandscape('JoWo', 'JoSh')(s0)!
      expect(goods(s1)).toStrictEqual([6, 0, 0])
      expect(s1.rondel).toStrictEqual({ ...rondel, joker: 5, wood: 3 })
    })
    it('can switch two tokens and take a third', () => {
      const s1 = loamyLandscape('ClWo', 'Sh')(s0)!
      expect(goods(s1)).toStrictEqual([2, 0, 0])
      expect(s1.rondel).toStrictEqual({ ...rondel, sheep: 5, clay: 0, wood: 5 })
    })
    it('does not have to switch', () => {
      const s1 = loamyLandscape('Sh')(s0)!
      expect(goods(s1)).toStrictEqual([2, 0, 0])
      expect(s1.rondel).toStrictEqual({ ...rondel, sheep: 5 })
    })
    it('gives each player one of the good in a short game', () => {
      const short = { ...start('CONFIG 3 france short'), rondel }
      const s1 = loamyLandscape('ShWo', 'Sh')(short)!
      expect(s1.players!.map((p, i) => p.sheep - short.players![i].sheep)).toStrictEqual([7, 1, 1])
    })
    it('reads one parameter alone as the good', () => {
      const s1 = loamyLandscape('JoSh')(s0)!
      expect(goods(s1)).toStrictEqual([3, 0, 0])
      expect(s1.rondel).toStrictEqual({ ...rondel, joker: 5 })
    })
    it('reads the first of two parameters as the switch', () => {
      const s1 = loamyLandscape('JoSh', 'Sh')(s0)!
      expect(goods(s1)).toStrictEqual([3, 0, 0])
      expect(s1.rondel).toStrictEqual({ ...rondel, joker: 4, sheep: 5 })
    })
    it('refuses a bad good or a bad pair', () => {
      const bad = [
        [],
        ['ClWo'],
        ['ClWo', ''],
        ['ClWo', 'Wo'],
        ['ClWo', 'ShGn'],
        ['ClWo', 'Jo'],
        ['', 'Sh'],
        ['Cl', 'Sh'],
        ['ClCl', 'Sh'],
        ['ClWoSh', 'Sh'],
        ['ClBr', 'Sh'],
        ['ClSn', 'Sh'], // the stone token is not on the rondel
        ['ClWo', 'Sh', 'Sh'],
      ]
      expect(bad.map((params) => loamyLandscape(...params)(s0))).toStrictEqual(bad.map(() => undefined))
    })
    it('retains undefined state', () => {
      expect(loamyLandscape('ClWo', 'Sh')(undefined)).toBeUndefined()
    })
  })

  describe('complete', () => {
    const goodOptions = ['Sh', 'Gn', 'Cl', 'JoSh', 'JoGn', 'JoCl']
    // not ClGn, because they are on the same position
    const pairOptions = ['ClJo', 'ClSh', 'ClWo', 'GnJo', 'GnSh', 'GnWo', 'JoSh', 'JoWo', 'ShWo']

    it('offers each useful pair, then the goods for no switch, and JoSh only one time', () => {
      expect(complete([])(s0)).toStrictEqual([...pairOptions, 'Sh', 'Gn', 'Cl', 'JoGn', 'JoCl'])
    })
    it('offers only goods that have a token', () => {
      const s1 = { ...s0, rondel: { pointingBefore: 5, clay: 1, wood: 2 } }
      expect(complete([])(s1)).toStrictEqual(['ClWo', 'Cl'])
      expect(complete(['ClWo'])(s1)).toStrictEqual(['Cl'])
    })
    it('offers the goods after a pair', () => {
      expect(complete(['ClWo'])(s0)).toStrictEqual(goodOptions)
    })
    it('completes after a good alone', () => {
      expect(complete(['Sh'])(s0)).toStrictEqual([''])
    })
    it('lets JoSh be the good alone, or a switch before a good', () => {
      expect(complete(['JoSh'])(s0)).toStrictEqual(['', ...goodOptions])
    })
    it('completes after the pair and the good', () => {
      expect(complete(['ClWo', 'Sh'])(s0)).toStrictEqual([''])
    })
    it('gives nothing for a bad param', () => {
      expect(complete(['Wo'])(s0)).toStrictEqual([])
      expect(complete(['ClSn', 'Sh'])(s0)).toStrictEqual([])
      expect(complete(['ClWo', 'Wo'])(s0)).toStrictEqual([])
      expect(complete(['ClWo', 'Sh', 'Sh'])(s0)).toStrictEqual([])
    })
    it('offers only moves that the reducer accepts', () => {
      const moves = complete([])(s0).flatMap((first) =>
        complete([first])(s0).map((second) => (second === '' ? [first] : [first, second]))
      )
      expect(moves.filter((params) => loamyLandscape(...params)(s0) === undefined)).toStrictEqual([])
    })
  })
})
