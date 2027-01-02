'use client'

import { CSSProperties, PointerEvent, ReactNode, isValidElement, useEffect, useMemo, useRef, useState } from 'react'
import { all, equals, filter, find, includes, map, range, reverse, uniq } from 'ramda'
import { completions, GameState, Tableau } from '@kennerspiel/ora'
import { Frame as TurnFrame } from '@kennerspiel/ora/dist/types'
import { useInstanceContext } from '@/context/InstanceContext'
import { engineColorToEntrantColor, pendingWorkContract } from '@/mcp/engine'
import { allDwellingPoints } from '@kennerspiel/ora/dist/board/landscape'
import { ErectionModal } from '../erection/index'
import { PlaceholderForUse } from '../erection/placeholderForUse'
import { flowSteps } from '../flowSteps'
import { take } from '../rondel/values'
import { ModalConvert } from '../sliders/modalConvert'
import { ModalSettle } from '../sliders/modalSettle'
import { Action, BuildingFrame, LotFrame } from './details'
import { infoOf, isPrior, prettyToken, sayCommand, SEAT } from './info'
import {
  Cell,
  cellAtPoint,
  cellKey,
  cellOfCommand,
  centreOf,
  commandAt,
  Lot,
  lotAt,
  settlementCells,
  TILE_HEIGHT,
  TILE_WIDTH,
  townOf,
} from './layout'
import { Lists, Move, PlanPicture, Seats, Sheet, SheetContent, Token, Tray, WheelPanel } from './panels'
import { SpriteSheets, useSprites } from './sprites'
import { useDevicePreference } from './useDevicePreference'
import { boundsOf, Box, diamondOf, Ground, Objects, Walker, walkerPoint, Walkers } from './world'
import classes from './town.module.css'

// The town view: all the lands of the game as one isometric map. One tap or click shows the details of a thing, and
// a tap is never an action: the button below the details does the action. The view sends the same text commands as
// the card view, and the engine says which tokens can come next.

type Playing = GameState & {
  players: Tableau[]
  frame: TurnFrame
  buildings: string[]
  plotPurchasePrices: number[]
  districtPurchasePrices: number[]
}

type View = { z: number; tx: number; ty: number }

type Focus = { at: number; pinned: boolean } & (
  | { kind: 'cell'; col: number; row: number }
  | { kind: 'plan'; code: string }
  | { kind: 'lot'; col: number; row: number }
)

const PAIR = /^-?\d+ -?\d+$/
const MIN_ZOOM = 0.16
const MAX_ZOOM = 1.25
// the width of a tile on the screen, in pixels, from which a level of detail shows
const SOME_DETAIL_WIDTH = 190
const FULL_DETAIL_WIDTH = 270
const MAIN_VERBS = ['CUT_PEAT', 'FELL_TREES', 'BUILD', 'USE', 'WORK_CONTRACT']
const names = (...list: (string | false | undefined)[]) => filter(Boolean, list).join(' ')
const words = (tokens: string[]) => tokens.join(' ')

// room around the cells for the roofs and the labels
const roomFor = ({ x, y, w, h }: Box): Box => ({ x: x - 40, y: y - 300, w: w + 80, h: h + 360 })

const hasOwnDialog = (id: string): boolean => {
  const made = ErectionModal({ id: id as never })
  return isValidElement(made) && made.type !== PlaceholderForUse
}

const lessMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

type TownProps = { state: Playing; onCards: () => void }

const Town = ({ state, onCards }: TownProps) => {
  const { controls, partial, setPartial, move, active, user, entrants, commands, moveColors, undo, redo } =
    useInstanceContext()
  const { players, frame } = state
  const stamp = commands.length

  // ---- the town -----------------------------------------------------------------------------------------------
  const town = useMemo(() => townOf(players), [players])
  const box = useMemo(() => roomFor(boundsOf(town.cells)), [town])
  const colours = useMemo(() => map(({ color }) => SEAT[color].fill, players), [players])
  const clergy = useMemo(() => map((player) => player.clergy as string[], players), [players])
  const values = useMemo(
    () =>
      new Map(
        players.flatMap((player, pi) => {
          const points = allDwellingPoints(player.landscape)
          return settlementCells(town, pi, (code) => code !== undefined && infoOf(code).settlement).map(
            (cell, n): [string, number] => [cellKey(cell.col, cell.row), points[n]]
          )
        })
      ),
    [players, town]
  )

  // the seat that this device plays: the player who must act, when that is this user
  const ownSeat = players.findIndex(
    ({ color }) =>
      find((entrant) => entrant.color === engineColorToEntrantColor(color), entrants)?.profile_id === user?.id
  )
  const me = active || ownSeat < 0 ? frame.activePlayerIndex : ownSeat
  // the land that the coordinates of a command are about
  const actor = frame.neutralBuildingPhase && partial[0] === 'BUILD' ? 1 : frame.activePlayerIndex

  // ---- what the engine allows now -----------------------------------------------------------------------------
  const top = useMemo(() => (active ? completions(state, []) : []), [state, active])
  const can = useMemo(() => {
    const after = (verb: string) => (includes(verb, top) ? completions(state, [verb]) : [])
    return {
      USE: after('USE'),
      BUILD: after('BUILD'),
      SETTLE: after('SETTLE'),
      WORK_CONTRACT: after('WORK_CONTRACT'),
      FELL_TREES: after('FELL_TREES'),
      CUT_PEAT: after('CUT_PEAT'),
      BUY_DISTRICT: after('BUY_DISTRICT'),
      BUY_PLOT: after('BUY_PLOT'),
    }
  }, [state, top])
  const completion = controls?.completion ?? []
  // a dialog of the card view sets the command back to its verb when the user closes it: that is no command in work
  const working = active && (partial.length > 1 || partial[0] === 'CONVERT')

  // The card view waits for its Send button. The town has no Send button: each command comes from a button or a
  // dialog of the town, so it goes to the server at once when the engine needs no more tokens, or when the user
  // chose the empty token (for example "no joker") and the engine accepts the command as it is.
  const [sending, setSending] = useState<string | undefined>(undefined)
  const sent = useRef<string | undefined>(undefined)
  // true for a command that the town started: a command that the card view left is not sent from here
  const own = useRef(false)
  const begin = (tokens: string[]) => {
    setSending(undefined)
    own.current = true
    setPartial(tokens)
  }
  const add = (choice: string) => {
    const next = [...partial, ...filter((token: string) => token !== '', choice.split(' '))]
    setSending(
      choice === '' && includes('', completions(state, next)) ? `${commands.length}:${words(next)}` : undefined
    )
    setPartial(next)
  }
  const key = `${commands.length}:${words(partial)}`
  const sendKey = active && partial.length > 0 && (equals([''], completion) || sending === key) ? key : undefined
  useEffect(() => {
    if (partial.length === 0) own.current = false
    if (sendKey === undefined || sendKey === sent.current || !own.current) return
    sent.current = sendKey
    void move()
  })
  const cancel = () => setPartial([])

  // ---- device choices -----------------------------------------------------------------------------------------
  const [showMoves, setShowMoves] = useDevicePreference<'on' | 'off'>('town.moves', 'on')
  const [showFuture, setShowFuture] = useDevicePreference<'on' | 'off'>('town.future', 'on')
  const [showWheel, setShowWheel] = useDevicePreference<'on' | 'off'>('town.wheel', 'off')
  const [showPlans, setShowPlans] = useDevicePreference<'on' | 'off'>('town.plans', 'on')
  const flip = (value: 'on' | 'off', set: (next: 'on' | 'off') => void) => () => set(value === 'on' ? 'off' : 'on')

  // ---- camera -------------------------------------------------------------------------------------------------
  const stage = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ z: 0.5, tx: 0, ty: 0 })
  const latest = useRef(view)
  useEffect(() => {
    latest.current = view
  })
  const flight = useRef(0)
  const toScreen = ([x, y]: [number, number]): [number, number] => [
    (x - box.x) * view.z + view.tx,
    (y - box.y) * view.z + view.ty,
  ]
  const toWorld = (sx: number, sy: number): [number, number] => [
    (sx - view.tx) / view.z + box.x,
    (sy - view.ty) / view.z + box.y,
  ]
  const zoomAt = (sx: number, sy: number, factor: number) =>
    setView((now) => {
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, now.z * factor))
      const k = z / now.z
      return { z, tx: sx - (sx - now.tx) * k, ty: sy - (sy - now.ty) * k }
    })
  const zoomMiddle = (factor: number) => () =>
    zoomAt((stage.current?.clientWidth ?? 0) / 2, (stage.current?.clientHeight ?? 0) / 2, factor)

  // the camera goes to the land of a player: at the start, when the turn goes to a new player, and when the map grows
  const [goal, setGoal] = useState<number | undefined>(undefined)
  const target = goal ?? me
  const first = useRef(true)
  useEffect(() => {
    const own = filter(({ pi }) => pi === target, town.land)
    if (stage.current === null || own.length === 0) return undefined
    const land = boundsOf(own)
    const { clientWidth: width, clientHeight: height } = stage.current
    const z = width < 600 ? 0.42 : 0.5
    const to = {
      z,
      tx: width / 2 - (land.x + land.w / 2 - box.x) * z,
      ty: height / 2 - 30 - (land.y + land.h / 2 - 60 - box.y) * z,
    }
    const from = latest.current
    const id = ++flight.current
    const start = performance.now()
    const time = first.current || lessMotion() ? 1 : 450
    first.current = false
    const step = (now: number) => {
      if (id !== flight.current) return
      const t = Math.min(1, (now - start) / time)
      const e = 1 - (1 - t) ** 3
      setView({
        z: from.z + (to.z - from.z) * e,
        tx: from.tx + (to.tx - from.tx) * e,
        ty: from.ty + (to.ty - from.ty) * e,
      })
      if (t < 1) requestAnimationFrame(step)
    }
    const frameId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frameId)
  }, [target, box, town])

  // the mouse wheel zooms at the pointer. React adds wheel listeners as passive, so this one is added by hand.
  useEffect(() => {
    const node = stage.current
    if (node === null) return undefined
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const { left, top: y } = node.getBoundingClientRect()
      zoomAt(event.clientX - left, event.clientY - y, Math.exp(-event.deltaY * 0.0015))
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [])

  // ---- tiles --------------------------------------------------------------------------------------------------
  // The level of detail follows the zoom: the simplest tiles for the view from far away, and the full detail only
  // when the user zooms in almost fully. A level that is not in the page yet shows as the level below it.
  const tileWidth = TILE_WIDTH * view.z
  const wanted = tileWidth >= FULL_DETAIL_WIDTH ? 2 : tileWidth >= SOME_DETAIL_WIDTH ? 1 : 0
  const { sheets, ids } = useSprites(range(0, wanted + 1))
  const lod = find((n) => sheets[n] !== undefined, reverse(range(0, wanted + 1))) ?? 0
  const lodOf = (tile: string) => find((n) => ids.has(`t${n}-${tile}-object`), [2, 1, 0])

  // a building or a clergyman that is new since the last move comes in with a short animation
  const signature = useMemo(
    () =>
      new Map(
        map(
          (cell): [string, string] => [`${cell.pi}:${commandAt(players, cell)}`, `${cell.code}/${cell.clergy}`],
          town.land
        )
      ),
    [town, players]
  )
  const [seen, setSeen] = useState(signature)
  const fresh = useMemo(
    () =>
      new Set(
        map(
          ({ col, row }: Cell) => cellKey(col, row),
          filter(
            (cell: Cell) => seen.get(`${cell.pi}:${commandAt(players, cell)}`) !== `${cell.code}/${cell.clergy}`,
            town.land
          )
        )
      ),
    [town, players, seen]
  )
  useEffect(() => {
    const timer = setTimeout(() => setSeen(signature), 900)
    return () => clearTimeout(timer)
  }, [signature])

  // ---- focus: the thing that shows its details ------------------------------------------------------------------
  const [held, setFocus] = useState<Focus | undefined>(undefined)
  const focus = held?.at === stamp && !working ? held : undefined
  const [pointers, setPointers] = useState(false)
  const [note, setNote] = useState<{ at: number; text: string } | undefined>(undefined)
  const say = (text: string) => setNote({ at: Date.now(), text })
  useEffect(() => {
    if (note === undefined) return undefined
    const timer = setTimeout(() => setNote(undefined), 3200)
    return () => clearTimeout(timer)
  }, [note])
  const [local, setLocal] = useState<{ at: number; sheet: SheetContent } | undefined>(undefined)
  const [contract, setContract] = useState<{ at: number; owner: number; pay: string } | undefined>(undefined)
  const closeSheet = () => setLocal(undefined)
  const ask = (sheet: Omit<SheetContent, 'onCancel'>) =>
    setLocal({ at: stamp, sheet: { ...sheet, onCancel: closeSheet } })

  // ---- marked cells: the engine wants a cell of the land, or the work contract wants a building ------------------
  const walkers = useRef(new Map<string, Walker>())
  const payments = (code: string) => completions(state, ['WORK_CONTRACT', code])
  const picks = useMemo(() => {
    if (working && completion.length > 0 && all((token) => PAIR.test(token), completion)) {
      return new Map(
        filter(
          (entry): entry is [string, { cell: Cell; run: () => void }] => entry !== undefined,
          map((token) => {
            const cell = cellOfCommand(town, players, actor, token)
            return cell && ([cellKey(cell.col, cell.row), { cell, run: () => add(token) }] as const)
          }, completion)
        )
      )
    }
    if (contract?.at === stamp && active) {
      return new Map(
        map(
          (cell: Cell): [string, { cell: Cell; run: () => void }] => [
            cellKey(cell.col, cell.row),
            { cell, run: () => begin(['WORK_CONTRACT', cell.code ?? '', contract.pay]) },
          ],
          filter(
            ({ pi, code }: Cell) =>
              pi === contract.owner &&
              code !== undefined &&
              includes(code, can.WORK_CONTRACT) &&
              includes(contract.pay, payments(code)),
            town.land
          )
        )
      )
    }
    return undefined
    // begin and payments read the same state as the other values here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [working, completion, town, players, actor, contract, stamp, active, can])
  const picking = picks !== undefined
  const stopPicking = () => {
    setContract(undefined)
    if (working) cancel()
  }

  // work contract: tap a free clergyman of a different player, choose the payment, then tap the building
  const contractWith = (walker: Walker) => {
    const owner = SEAT[players[walker.pi].color].name
    const theirs = filter(
      ({ pi, code }) => pi === walker.pi && code !== undefined && includes(code, can.WORK_CONTRACT),
      town.land
    )
    const kinds = filter((pay) => pay !== '', uniq(theirs.flatMap(({ code }) => payments(code ?? ''))))
    if (kinds.length === 0) {
      say(`A work contract with ${owner} is not possible now`)
      return
    }
    ask({
      title: `Work contract with ${owner}`,
      text: `What do you give ${owner}? After that, tap the building that you want to use.`,
      options: map(
        (pay) => ({
          label: prettyToken(pay),
          run: () => {
            closeSheet()
            setContract({ at: stamp, owner: walker.pi, pay })
          },
        }),
        kinds
      ),
    })
  }

  // ---- pointer: drag moves the map, two fingers zoom, and a tap or a click chooses --------------------------------
  const fingers = useRef(new Map<number, [number, number]>())
  const drag = useRef({ moved: false, spread: 0 })
  const pointOf = (event: PointerEvent): [number, number] => {
    const rect = stage.current?.getBoundingClientRect()
    return [event.clientX - (rect?.left ?? 0), event.clientY - (rect?.top ?? 0)]
  }
  const cellBelow = (sx: number, sy: number) => cellAtPoint(...toWorld(sx, sy))
  const walkerBelow = (sx: number, sy: number) =>
    find(
      (walker) => {
        const [x, y] = toScreen(walkerPoint(walker))
        return Math.abs(sx - x) < Math.max(14, 34 * view.z) && sy > y - Math.max(30, 80 * view.z) && sy < y + 10
      },
      [...walkers.current.values()]
    )

  const tap = (sx: number, sy: number) => {
    const [col, row] = cellBelow(sx, sy)
    if (picks !== undefined) {
      const pick = picks.get(cellKey(col, row))
      if (pick) pick.run()
      else stopPicking()
      return
    }
    const walker = walkerBelow(sx, sy)
    if (walker !== undefined && active && walker.pi !== me) {
      contractWith(walker)
      return
    }
    if (town.at(col, row)?.code !== undefined) {
      setFocus({ at: stamp, pinned: true, kind: 'cell', col, row })
      return
    }
    if (lotAt(town, players, me, col, row) !== undefined) {
      setFocus({ at: stamp, pinned: true, kind: 'lot', col, row })
      return
    }
    // plain background: show or hide the pointers above the free clergy
    if (focus === undefined) setPointers(!pointers)
    setFocus(undefined)
  }

  const onPointerDown = (event: PointerEvent) => {
    fingers.current.set(event.pointerId, pointOf(event))
    drag.current = { moved: fingers.current.size > 1, spread: 0 }
    flight.current += 1
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent) => {
    const [sx, sy] = pointOf(event)
    const before = fingers.current.get(event.pointerId)
    if (before === undefined) {
      // the mouse moves with no button down: the details follow it, but a pinned frame stays
      if (event.pointerType !== 'mouse' || picking || focus?.pinned) return
      const [col, row] = cellBelow(sx, sy)
      const same = focus?.kind === 'cell' && focus.col === col && focus.row === row
      if (town.at(col, row)?.code === undefined) {
        if (focus !== undefined) setFocus(undefined)
      } else if (!same) setFocus({ at: stamp, pinned: false, kind: 'cell', col, row })
      return
    }
    fingers.current.set(event.pointerId, [sx, sy])
    const points = [...fingers.current.values()]
    if (points.length === 2) {
      const spread = Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1])
      if (drag.current.spread > 0)
        zoomAt((points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2, spread / drag.current.spread)
      drag.current = { moved: true, spread }
      return
    }
    const [dx, dy] = [sx - before[0], sy - before[1]]
    if (!drag.current.moved && Math.hypot(dx, dy) < 5) {
      fingers.current.set(event.pointerId, before)
      return
    }
    drag.current.moved = true
    setView((now) => ({ ...now, tx: now.tx + dx, ty: now.ty + dy }))
  }
  const onPointerUp = (event: PointerEvent) => {
    const was = fingers.current.delete(event.pointerId)
    if (was && !drag.current.moved && fingers.current.size === 0) tap(...pointOf(event))
  }
  const onPointerCancel = (event: PointerEvent) => {
    fingers.current.delete(event.pointerId)
  }

  // ---- the action of the focus ------------------------------------------------------------------------------------
  const cellOfFocus = focus?.kind === 'cell' ? town.at(focus.col, focus.row) : undefined
  const lot: Lot | undefined = focus?.kind === 'lot' ? lotAt(town, players, me, focus.col, focus.row) : undefined
  const ownerFill = (cell: Cell) => colours[cell.pi ?? 0]

  const cellAction = (cell: Cell): Action | undefined => {
    const info = infoOf(cell.code ?? '')
    const mine = cell.pi === me
    const at = commandAt(players, cell)
    if (!active || info.settlement) return undefined
    if (info.feature) {
      const verb = cell.code === 'LFO' ? 'FELL_TREES' : 'CUT_PEAT'
      if (!mine) return undefined
      return includes(at, can[verb])
        ? { label: verb === 'FELL_TREES' ? 'Fell trees' : 'Cut peat', run: () => begin([verb, ...at.split(' ')]) }
        : { label: 'Not now' }
    }
    if (includes(cell.code, can.USE))
      return { label: 'Use', seal: mine ? undefined : ownerFill(cell), run: () => begin(['USE', cell.code ?? '']) }
    if (cell.clergy) return { label: 'Occupied' }
    if (mine) return { label: 'Not now' }
    return includes(cell.code, can.WORK_CONTRACT)
      ? {
          label: 'Work contract',
          seal: ownerFill(cell),
          run: () => {
            setFocus(undefined)
            setPointers(true)
            say(`For a work contract, tap a free clergyman of ${SEAT[players[cell.pi ?? 0].color].name}`)
          },
        }
      : undefined
  }

  const planAction = (code: string): Action | undefined => {
    const { settlement } = infoOf(code)
    const verb = settlement ? 'SETTLE' : 'BUILD'
    if (!active) return undefined
    return includes(code, can[verb])
      ? { label: settlement ? 'Settle' : 'Build', run: () => begin([verb, code]) }
      : { label: settlement ? 'Cannot settle now' : 'Cannot build now' }
  }

  const lotAction = ({ kind, y, side }: Lot): Action | undefined => {
    const verb = kind === 'district' ? 'BUY_DISTRICT' : 'BUY_PLOT'
    const price = (kind === 'district' ? state.districtPurchasePrices : state.plotPurchasePrices)[0]
    if (!active) return undefined
    if (!includes(String(y), can[verb])) return { label: 'Not in this turn' }
    const sides = filter((token) => side === undefined || token === side, completions(state, [verb, String(y)]))
    if (sides.length === 0) return { label: 'Not possible here' }
    return {
      label: kind === 'district' ? 'Buy district' : 'Buy plot',
      run: () =>
        ask({
          title: `${kind === 'district' ? 'Buy a district' : 'Buy a plot'} for ${price} coins`,
          text:
            kind === 'district'
              ? 'Which side of the district tile do you want?'
              : 'The plot goes on this side of your land.',
          options: map(
            (token) => ({ label: prettyToken(token), run: () => (closeSheet(), begin([verb, String(y), token])) }),
            sides
          ),
        }),
    }
  }

  // ---- sheets that come from the command in work ------------------------------------------------------------------
  const clergyChoice = active && partial.length === 0 && includes('WITH_LAYBROTHER', top)
  const pending = pendingWorkContract(state as never)
  const verb = partial[0]
  const ownDialog = working && !picking && verb === 'USE' && partial.length === 2 && hasOwnDialog(partial[1])
  const settleDialog = working && !picking && verb === 'SETTLE' && partial.length === 4 && !includes('', completion)
  const convertDialog = working && verb === 'CONVERT' && !includes('', completion)
  const harvest = working && !picking && (verb === 'FELL_TREES' || verb === 'CUT_PEAT') && partial.length === 3
  const wheelValue = (token?: number) =>
    token === undefined || state.config === undefined ? 0 : take(state.rondel?.pointingBefore ?? 0, token, state.config)

  const sheetOfCommand = (): SheetContent | undefined => {
    if (local?.at === stamp) return local.sheet
    if (clergyChoice) {
      return {
        title: 'Work contract',
        text: pending
          ? `${SEAT[pending.contractor].name} wants to use your ${infoOf(pending.building).name}. Which clergyman do you send?`
          : 'Which clergyman do you send?',
        options: map(
          (token: string) => ({
            label: token === 'WITH_PRIOR' ? 'The prior' : 'A lay brother',
            run: () => begin([token]),
          }),
          filter((token: string) => token.startsWith('WITH_'), top)
        ),
      }
    }
    if (!working || picking || ownDialog || settleDialog || convertDialog || completion.length === 0) return undefined
    if (harvest) {
      const wood = verb === 'FELL_TREES'
      const good = wood ? 'wood' : 'peat'
      return {
        title: wood ? 'Fell trees' : 'Cut peat',
        text: `Which token do you want to reset to zero, and for how much ${good}?`,
        onCancel: cancel,
        options: map(
          (token) =>
            token === ''
              ? {
                  label: `${wood ? 'Wood' : 'Peat'} token: ${wheelValue(wood ? state.rondel?.wood : state.rondel?.peat)} ${good}`,
                  icon: <Token letter={wood ? 'W' : 'P'} fill={wood ? '#8a5a35' : '#4f4a44'} />,
                  run: () => add(''),
                }
              : {
                  label: `Joker token: ${wheelValue(state.rondel?.joker)} ${good}`,
                  icon: <Token letter="J" fill="#b4432f" />,
                  run: () => add(token),
                },
          completion
        ),
      }
    }
    return {
      title: sayCommand(words(partial)),
      text: completion.length > 12 ? 'Choose one. Scroll for more.' : 'Choose one.',
      onCancel: cancel,
      options: map((token) => ({ label: prettyToken(token), run: () => add(token) }), completion),
    }
  }
  const sheet = sheetOfCommand()

  // ---- the turn: what the player can still do, and the end of the turn --------------------------------------------
  const mainOpen = !frame.mainActionUsed && MAIN_VERBS.some((name) => includes(name, top))
  const strong = filter(Boolean, [
    mainOpen && 'Main action',
    frame.mainActionUsed && includes('USE', top) && 'Use a building',
    includes('SETTLE', top) && 'Settle',
  ]) as string[]
  const plain = filter(Boolean, [
    frame.mainActionUsed && includes('BUILD', top) && 'Build',
    (includes('BUY_PLOT', top) || includes('BUY_DISTRICT', top)) && 'Buy land',
  ]) as string[]
  const endTurn = () =>
    strong.length === 0
      ? begin(['COMMIT'])
      : ask({
          title: 'End your turn now?',
          text: `You can still do this: ${strong.join(', ').toLowerCase()}.`,
          options: [{ label: 'End the turn', run: () => (closeSheet(), begin(['COMMIT'])) }],
        })
  const activeSeat = SEAT[players[frame.activePlayerIndex].color]
  const turn: ReactNode = active ? (
    clergyChoice ? (
      <span className={names(classes.todo, classes.strong)}>Choose a clergyman</span>
    ) : (
      <>
        {map(
          (text) => (
            <span key={text} className={names(classes.todo, classes.strong)}>
              {text}
            </span>
          ),
          strong
        )}
        {map(
          (text) => (
            <span key={text} className={classes.todo}>
              {text}
            </span>
          ),
          plain
        )}
        {includes('WITH_PRIOR', top) && (
          <button
            type="button"
            className={names(classes.todo, classes.choice)}
            onClick={() => begin(['WITH_PRIOR'])}
            title="Your next building gets the prior, not a lay brother"
          >
            Send the prior next
          </button>
        )}
        <button
          type="button"
          className={names(classes.end, strong.length > 0 && classes.wait)}
          disabled={!includes('COMMIT', top)}
          onClick={endTurn}
        >
          End turn
        </button>
      </>
    )
  ) : (
    <span className={classes.todo}>
      {pending ? `${SEAT[pending.owner].name} chooses a clergyman` : `${activeSeat.name} plays now`}
    </span>
  )

  // ---- lists ------------------------------------------------------------------------------------------------------
  const moves = useMemo(
    () =>
      commands.slice(2).map((command, index): Move => {
        const colour = moveColors?.[index]
        return { text: sayCommand(command), fill: colour ? SEAT[colour].fill : undefined }
      }),
    [commands, moveColors]
  )
  const steps = useMemo(() => flowSteps((controls?.flow ?? []).slice(0, 40)), [controls?.flow])

  // ---- where the details go ---------------------------------------------------------------------------------------
  const screenBox = (cells: Pick<Cell, 'col' | 'row'>[]): CSSProperties => {
    const { x, y, w, h } = boundsOf(cells)
    const [left, topEdge] = toScreen([x, y])
    return { left: left - 8, top: topEdge - 8, width: w * view.z + 16, height: h * view.z + 16 }
  }
  const banner = picking
    ? contract?.at === stamp
      ? `Tap a building of ${SEAT[players[contract.owner].color].name} to use it`
      : `${sayCommand(words(partial))}: tap a marked cell`
    : undefined
  const planCode = focus?.kind === 'plan' ? focus.code : undefined

  return (
    <div className={classes.town}>
      <SpriteSheets sheets={sheets} />
      <div
        ref={stage}
        className={classes.stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <svg
          className={names(classes.world, pointers && classes.pointers)}
          role="img"
          aria-label="The lands of all players as one isometric town map"
          viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
          style={{ width: box.w * view.z, height: box.h * view.z, transform: `translate(${view.tx}px, ${view.ty}px)` }}
        >
          <Ground town={town} lod={lod} ids={ids} />
          <g>
            {cellOfFocus && <polygon className={classes.mark} points={diamondOf(cellOfFocus)} />}
            {lot &&
              map(
                (cell) => (
                  <polygon
                    key={cellKey(cell.col, cell.row)}
                    className={names(classes.mark, classes.lot)}
                    points={diamondOf(cell)}
                  />
                ),
                lot.cells
              )}
          </g>
          <Objects town={town} lod={lod} ids={ids} colours={colours} fresh={fresh} />
          <g>
            {picks &&
              map(
                ({ cell }) => (
                  <polygon
                    key={cellKey(cell.col, cell.row)}
                    className={names(classes.mark, classes.pick)}
                    points={diamondOf(cell)}
                  />
                ),
                [...picks.values()]
              )}
          </g>
          <Walkers town={town} clergy={clergy} colours={colours} storeRef={walkers} still={lessMotion()} />
        </svg>
      </div>

      {!picking && cellOfFocus?.code && (
        <BuildingFrame
          style={screenBox([cellOfFocus])}
          info={infoOf(cellOfFocus.code)}
          built={{ clergy: cellOfFocus.clergy, value: values.get(cellKey(cellOfFocus.col, cellOfFocus.row)) }}
          pinned={focus?.pinned ?? false}
          action={cellAction(cellOfFocus)}
        />
      )}
      {!picking && lot && (
        <LotFrame
          style={screenBox(lot.cells)}
          kind={lot.kind}
          side={lot.side}
          price={(lot.kind === 'district' ? state.districtPurchasePrices : state.plotPurchasePrices)[0]}
          pinned
          action={lotAction(lot)}
        />
      )}
      {planCode && (
        <div className={names(classes.glass, classes.preview, focus?.pinned && classes.pinned)}>
          <div className={classes.picture} style={{ color: colours[me] }}>
            <PlanPicture code={planCode} lod={lodOf(infoOf(planCode).tile ?? '')} />
            <BuildingFrame info={infoOf(planCode)} pinned={focus?.pinned ?? false} action={planAction(planCode)} />
          </div>
        </div>
      )}

      <Seats
        players={players}
        open={frame.activePlayerIndex}
        totals={map((score) => score?.total, controls?.score ?? [])}
        onSeat={(index) => (setGoal(undefined), setTimeout(() => setGoal(index), 0))}
        onConvert={active && includes('CONVERT', top) ? () => begin(['CONVERT']) : undefined}
      />
      <Lists
        moves={moves}
        steps={steps}
        showMoves={showMoves === 'on'}
        showFuture={showFuture === 'on'}
        onMoves={flip(showMoves, setShowMoves)}
        onFuture={flip(showFuture, setShowFuture)}
        undo={undo}
        redo={redo}
      />
      <div className={names(classes.hud, classes.tools)}>
        <button
          type="button"
          className={names(classes.glass, classes.pill)}
          aria-expanded={showWheel === 'on'}
          onClick={flip(showWheel, setShowWheel)}
        >
          Rondel
        </button>
        <button type="button" className={names(classes.glass, classes.pill)} onClick={onCards}>
          Card view
        </button>
        <button
          type="button"
          className={names(classes.glass, classes.round)}
          aria-label="Zoom in"
          onClick={zoomMiddle(1.25)}
        >
          +
        </button>
        <button
          type="button"
          className={names(classes.glass, classes.round)}
          aria-label="Zoom out"
          onClick={zoomMiddle(0.8)}
        >
          −
        </button>
      </div>
      <WheelPanel
        open={showWheel === 'on'}
        round={frame.settlementRound}
        districts={state.districtPurchasePrices ?? []}
        plots={state.plotPurchasePrices ?? []}
      />

      {banner && (
        <output className={names(classes.glass, classes.banner)}>
          {banner}
          <button type="button" className={classes.link} onClick={stopPicking}>
            Cancel
          </button>
        </output>
      )}
      {note && <output className={names(classes.glass, classes.toast)}>{note.text}</output>}

      <Tray
        buildings={state.buildings}
        settlements={players[me].settlements}
        fill={colours[me]}
        lodOf={lodOf}
        chosen={planCode}
        open={showPlans === 'on'}
        onToggle={flip(showPlans, setShowPlans)}
        onPlan={(code, pinned) =>
          !pinned && focus?.pinned ? undefined : setFocus({ at: stamp, pinned, kind: 'plan', code })
        }
        onLeave={() => (focus?.kind === 'plan' && !focus.pinned ? setFocus(undefined) : undefined)}
        turn={turn}
      />

      {sheet && <Sheet {...sheet} />}
      {ownDialog && <ErectionModal key={words(partial)} id={partial[1] as never} />}
      {settleDialog && <ModalSettle key={words(partial)} />}
      {convertDialog && <ModalConvert key={words(partial)} />}
    </div>
  )
}

export const TownView = ({ onCards }: { onCards: () => void }) => {
  const { state } = useInstanceContext()
  if (state === undefined || state.players === undefined || state.frame === undefined) return null
  return <Town state={state as unknown as Playing} onCards={onCards} />
}
