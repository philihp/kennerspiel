import { describe as d, it as test, expect } from '../../../testHelpers'
import { Tableau } from 'hathora-et-labora-game'
import { PlayerColor } from 'hathora-et-labora-game/dist/types'
import { tableauActive, TableauActiveContext } from '../tableauActive'

const player = (color: PlayerColor): Tableau => ({ color }) as unknown as Tableau

const white = player(PlayerColor.White)
const blue = player(PlayerColor.Blue)
const green = player(PlayerColor.Green)
const red = player(PlayerColor.Red)
const players = [white, blue, green, red]

const base: TableauActiveContext = {
  active: true,
  hasControls: true,
  command: 'BUILD',
  soloNeutralBuild: false,
  players,
  activePlayerIndex: 0,
  ownsTableau: () => true,
}

const activeColors = (ctx: TableauActiveContext) => players.filter(tableauActive(ctx)).map(({ color }) => color)

d('tableauActive', () => {
  // game c857db26: one user controls all four colors, white builds
  test('hotseat: only the board of the player that the engine waits for', () =>
    expect(activeColors(base)).toStrictEqual([PlayerColor.White]))

  test('follows the active player index', () =>
    expect(activeColors({ ...base, activePlayerIndex: 2 })).toStrictEqual([PlayerColor.Green]))

  test('no board when the viewer does not control the active player', () =>
    expect(activeColors({ ...base, ownsTableau: (t) => t === blue })).toStrictEqual([]))

  test('no board without controls', () => expect(activeColors({ ...base, hasControls: false })).toStrictEqual([]))

  test('no board when the context is not active', () =>
    expect(activeColors({ ...base, active: false })).toStrictEqual([]))

  test('solo neutral build: BUILD goes on the neutral board', () =>
    expect(
      [white, blue].filter(tableauActive({ ...base, players: [white, blue], soloNeutralBuild: true, command: 'BUILD' }))
    ).toStrictEqual([blue]))

  test('solo neutral build: SETTLE goes on the board of the player', () =>
    expect(
      [white, blue].filter(
        tableauActive({ ...base, players: [white, blue], soloNeutralBuild: true, command: 'SETTLE' })
      )
    ).toStrictEqual([white]))

  test('unknown active player index gives no board', () =>
    expect(activeColors({ ...base, activePlayerIndex: undefined })).toStrictEqual([]))
})
