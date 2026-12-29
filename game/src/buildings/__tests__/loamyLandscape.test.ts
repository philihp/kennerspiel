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
      const s1 = loamyLandscape('Sh', 'ShWo')(s0)!
      expect(goods(s1)).toStrictEqual([6, 0, 0])
      // sheep goes to zero, and wood stays where sheep was
      expect(s1.rondel).toStrictEqual({ ...rondel, sheep: 5, wood: 4 })
    })
    it('takes grain', () => {
      const s1 = loamyLandscape('Gn', 'WoGn')(s0)!
      expect(goods(s1)).toStrictEqual([0, 6, 0])
      expect(s1.rondel).toStrictEqual({ ...rondel, grain: 5, wood: 5 })
    })
    it('takes clay', () => {
      const s1 = loamyLandscape('Cl', 'ClWo')(s0)!
      expect(goods(s1)).toStrictEqual([0, 0, 6])
      expect(s1.rondel).toStrictEqual({ ...rondel, clay: 5, wood: 5 })
    })
    it('can switch the joker and then take with the joker', () => {
      const s1 = loamyLandscape('JoSh', 'JoWo')(s0)!
      expect(goods(s1)).toStrictEqual([6, 0, 0])
      expect(s1.rondel).toStrictEqual({ ...rondel, joker: 5, wood: 3 })
    })
    it('can switch two tokens and take a third', () => {
      const s1 = loamyLandscape('Sh', 'ClWo')(s0)!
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
      const s1 = loamyLandscape('Sh', 'ShWo')(short)!
      expect(s1.players!.map((p, i) => p.sheep - short.players![i].sheep)).toStrictEqual([7, 1, 1])
    })
    it('refuses a bad good or a bad pair', () => {
      const bad = [
        ['', 'ClWo'],
        ['Wo', 'ClWo'],
        ['ShGn', 'ClWo'],
        ['Jo', 'ClWo'],
        ['Sh', 'Cl'],
        ['Sh', 'ClCl'],
        ['Sh', 'ClWoSh'],
        ['Sh', 'ClBr'],
        ['Sh', 'ClSn'], // the stone token is not on the rondel
      ]
      expect(bad.map(([good, pair]) => loamyLandscape(good, pair)(s0))).toStrictEqual(bad.map(() => undefined))
    })
    it('retains undefined state', () => {
      expect(loamyLandscape('Sh', 'ClWo')(undefined)).toBeUndefined()
    })
  })

  describe('complete', () => {
    it('offers the three goods, with their token or with the joker', () => {
      expect(complete([])(s0)).toStrictEqual(['Sh', 'Gn', 'Cl', 'JoSh', 'JoGn', 'JoCl'])
    })
    it('offers only goods that have a token', () => {
      const s1 = { ...s0, rondel: { pointingBefore: 5, clay: 1, wood: 2 } }
      expect(complete([])(s1)).toStrictEqual(['Cl'])
    })
    it('offers each useful pair one time, or no switch', () => {
      // not ClGn, because they are on the same position
      expect(complete(['Sh'])(s0)).toStrictEqual([
        '',
        'ClJo',
        'ClSh',
        'ClWo',
        'GnJo',
        'GnSh',
        'GnWo',
        'JoSh',
        'JoWo',
        'ShWo',
      ])
    })
    it('completes after the pair', () => {
      expect(complete(['Sh', 'ClWo'])(s0)).toStrictEqual([''])
    })
    it('gives nothing for a bad param', () => {
      expect(complete(['Wo'])(s0)).toStrictEqual([])
      expect(complete(['Sh', 'ClSn'])(s0)).toStrictEqual([])
      expect(complete(['Sh', 'ClWo', 'Sh'])(s0)).toStrictEqual([])
    })
    it('offers only moves that the reducer accepts', () => {
      const moves = complete([])(s0).flatMap((good) => complete([good])(s0).map((pair) => [good, pair]))
      expect(moves.filter(([good, pair]) => loamyLandscape(good, pair)(s0) === undefined)).toStrictEqual([])
    })
  })
})
