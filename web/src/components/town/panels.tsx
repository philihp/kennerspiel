import { ReactNode, useEffect, useRef } from 'react'
import { addIndex, filter, map, range, reverse } from 'ramda'
import { Tableau } from '@kennerspiel/ora'
import { FlowStep } from '../flowSteps'
import { Rondel } from '../rondel/rondel'
import { Good } from './details'
import { GOODS, infoOf, SEAT } from './info'
import classes from './town.module.css'

// The parts of the town view that are not the map: the seats, the two lists, the wheel, the plans row and the sheet.
// A part that floats on the map is information. A part that is attached to the window does the actions of the game.

const names = (...list: (string | false | undefined)[]) => filter(Boolean, list).join(' ')
const indexed = <T,>(fn: (item: T, index: number) => ReactNode, list: T[]) => addIndex<T, ReactNode>(map)(fn, list)

// ---- seats: one pill for each player. The pill of the player whose turn it is opens and shows the goods. ---------

const goodsOf = (player: Tableau): [string, number][] =>
  filter(
    ([, amount]) => amount > 0,
    map(
      (good): [string, number] => [good, (player as unknown as Record<string, number>)[good] ?? 0],
      Object.keys(GOODS)
    )
  )

type SeatsProps = {
  players: Tableau[]
  open: number
  totals: (number | undefined)[]
  onSeat: (index: number) => void
  // no function: the player cannot convert now
  onConvert?: () => void
}

export const Seats = ({ players, open, totals, onSeat, onConvert }: SeatsProps) => (
  <div className={names(classes.hud, classes.seats)}>
    {indexed((player, index) => {
      const goods = goodsOf(player)
      const seat = SEAT[player.color]
      return (
        <div key={player.color} className={names(classes.glass, classes.seat, index === open && classes.open)}>
          <button
            type="button"
            className={classes.who}
            onClick={() => onSeat(index)}
            title={`Go to the land of ${seat.name}`}
          >
            <i style={{ background: seat.fill }} />
            {seat.name}
            {totals[index] !== undefined && <small>{totals[index]}</small>}
          </button>
          <div className={classes.more} aria-hidden={index !== open}>
            {map(
              ([good, amount]) => (
                <span key={good} title={`${amount} ${good}`}>
                  {amount}
                  <Good code={GOODS[good]} size={18} />
                </span>
              ),
              goods
            )}
            <b className={classes.different} title="The number of different goods">
              {goods.length} different
            </b>
            <button type="button" disabled={onConvert === undefined || index !== open} onClick={onConvert}>
              Convert
            </button>
          </div>
        </div>
      )
    }, players)}
  </div>
)

// ---- the two lists: the moves (newest at the bottom) and the future moves -----------------------------------------

export type Move = { text: string; fill?: string }

type ListsProps = {
  moves: Move[]
  steps: FlowStep[]
  showMoves: boolean
  showFuture: boolean
  onMoves: () => void
  onFuture: () => void
  undo?: () => void
  redo?: () => void
}

const turnText = ({ round, settle, bonus }: FlowStep['turns'][number]): string => {
  if (settle) return 'Settlement'
  if (bonus) return 'Bonus round'
  return `Round ${round}`
}

export const Lists = ({ moves, steps, showMoves, showFuture, onMoves, onFuture, undo, redo }: ListsProps) => {
  const log = useRef<HTMLOListElement>(null)
  // the newest move is at the bottom, and it must be in view
  useEffect(() => {
    if (log.current && showMoves) log.current.scrollTop = log.current.scrollHeight
  }, [moves.length, showMoves, showFuture])
  return (
    <div className={names(classes.side, showMoves && showFuture && classes.both)}>
      <div className={names(classes.glass, classes.listFrame, classes.log, !showMoves && classes.shut)}>
        <h2>
          <span>Moves</span>
          {showMoves && (
            <span className={classes.steps}>
              <button type="button" disabled={undo === undefined} onClick={undo} title="Look at the move before">
                Back
              </button>
              <button type="button" disabled={redo === undefined} onClick={redo} title="Look at the next move">
                Forward
              </button>
            </span>
          )}
          <button type="button" onClick={onMoves}>
            {showMoves ? 'Hide' : 'Show'}
          </button>
        </h2>
        <ol ref={log}>
          {indexed(
            ({ text, fill }, index) => (
              <li key={index}>
                <i style={{ background: fill }} />
                {text}
              </li>
            ),
            moves
          )}
        </ol>
      </div>
      <div className={names(classes.glass, classes.listFrame, classes.future, !showFuture && classes.shut)}>
        <h2>
          <span>Future moves</span>
          <button type="button" onClick={onFuture}>
            {showFuture ? 'Hide' : 'Show'}
          </button>
        </h2>
        <ol>
          {indexed(
            (step, index) => [
              step.title && (
                <li key={`${index}:title`} className={classes.mark}>
                  {step.title}
                </li>
              ),
              ...indexed(
                (event, n) => (
                  <li key={`${index}:event:${n}`}>
                    <small>{event}</small>
                  </li>
                ),
                step.events
              ),
              step.introduced.length > 0 && (
                <li key={`${index}:new`}>
                  <small>New: {map((id) => infoOf(id).name, step.introduced).join(', ')}</small>
                </li>
              ),
              ...indexed(
                (turn, n) => (
                  <li key={`${index}:turn:${n}`} className={index === 0 && n === 0 ? classes.now : undefined}>
                    <i style={{ background: turn.player ? SEAT[turn.player].fill : 'transparent' }} />
                    {turn.player ? SEAT[turn.player].name : 'All'}
                    <small>{turnText(turn)}</small>
                  </li>
                ),
                step.turns
              ),
            ],
            steps
          )}
        </ol>
      </div>
    </div>
  )
}

// ---- the production wheel: a floating panel that opens from the top right ------------------------------------------

// The prices of the land that is left, as a stack of cards: the next card is at the front with its picture, and each
// later card shows its price above it.
const STEP = 19
const CARD = { w: 136, h: 78 }
const diamond = (x: number, y: number, fill: string) => (
  <path key={`${x},${y}`} d={`M${x} ${y - 7}l14 7l-14 7l-14 -7Z`} fill={fill} stroke="#3a2f28" strokeWidth={0.6} />
)
// a district is a row of 5 cells (2 with a forest or a moor), a plot is 2 x 2 cells of the coast or of the mountain
const PICTURES = {
  district: map((n: number) => diamond(34 + n * 14, 57 - n * 7, n < 2 ? '#84b65a' : '#9cc968'), range(0, 5)),
  plot: [
    diamond(54, 36, '#74b4d2'),
    diamond(40, 43, '#74b4d2'),
    diamond(68, 43, '#e8d6a2'),
    diamond(54, 50, '#e8d6a2'),
    diamond(96, 36, '#93b566'),
    diamond(82, 43, '#93b566'),
    diamond(110, 43, '#aba695'),
    diamond(96, 50, '#aba695'),
  ],
}
const Coin = ({ x, y, price }: { x: number; y: number; price: number }) => (
  <g>
    <circle cx={x} cy={y} r={7.5} fill="#e8bd4e" stroke="#8a6a24" strokeWidth={1} />
    <text x={x} y={y + 3.6} textAnchor="middle" fontSize={10.5} fontWeight="bold" fill="#3a2f28">
      {price}
    </text>
  </g>
)

const PriceStack = ({ kind, prices }: { kind: 'district' | 'plot'; prices: number[] }) => {
  const title = kind === 'district' ? 'Districts' : 'Plots'
  const behind = Math.max(0, prices.length - 1)
  const said =
    prices.length === 0
      ? `${title}: none left`
      : `${title}: the next costs ${prices[0]}, then ${prices.slice(1).join(', ') || 'no more'}`
  return (
    <figure className={classes.stack}>
      <figcaption>
        {title} <small>{prices.length} left</small>
      </figcaption>
      <svg viewBox={`0 0 ${CARD.w + 8} ${CARD.h + 8 * STEP + 8}`} role="img" aria-label={said}>
        {indexed((price, index) => {
          // the last card is drawn first, at the back and at the top
          const back = behind - index
          const tilt = back === 0 ? 0 : ((index * 7) % 5) - 2
          return (
            <g
              key={index}
              transform={`translate(4 ${4 + index * STEP}) rotate(${tilt * 0.6} ${CARD.w / 2} ${CARD.h / 2})`}
            >
              <rect
                width={CARD.w}
                height={CARD.h}
                rx={7}
                fill={back === 0 ? '#fbf6e6' : '#efe6cc'}
                stroke="#3a2f28"
                strokeWidth={1}
              />
              <Coin x={CARD.w - 14} y={10.5} price={price} />
              {back === 0 && (
                <>
                  <text x={9} y={14} fontSize={10.5} fontStyle="italic" fill="#3a2f28">
                    Next
                  </text>
                  {PICTURES[kind]}
                </>
              )}
            </g>
          )
        }, reverse(prices))}
        {prices.length === 0 && (
          <text x={CARD.w / 2 + 4} y={40} textAnchor="middle" fontSize={12} fontStyle="italic" fill="#3a2f28">
            None left
          </text>
        )}
      </svg>
    </figure>
  )
}

type WheelProps = { open: boolean; districts: number[]; plots: number[] }

export const WheelPanel = ({ open, districts, plots }: WheelProps) => (
  <div className={names(classes.glass, classes.wheel, open && classes.open)} aria-hidden={!open}>
    <Rondel />
    <div className={classes.stacks}>
      <PriceStack kind="district" prices={districts} />
      <PriceStack kind="plot" prices={plots} />
    </div>
  </div>
)

// ---- the sheet: a short list of choices. On a phone it comes from the bottom. ---------------------------------------

export type Option = { label: string; icon?: ReactNode; run: () => void }
export type SheetContent = { title: string; text?: string; options: Option[]; onCancel?: () => void }

export const Sheet = ({ title, text, options, onCancel }: SheetContent) => (
  <>
    <button type="button" className={classes.scrim} aria-label="Close" onClick={onCancel} />
    <dialog open className={names(classes.glass, classes.sheet)} aria-label={title}>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      <div className={classes.options}>
        {indexed(
          ({ label, icon, run }, index) => (
            <button key={index} type="button" onClick={run}>
              {icon}
              <span>{label}</span>
            </button>
          ),
          options
        )}
      </div>
      {onCancel && (
        <button type="button" className={classes.cancel} onClick={onCancel}>
          Cancel
        </button>
      )}
    </dialog>
  </>
)

// a wheel token as a small disc with its letter
export const Token = ({ letter, fill }: { letter: string; fill: string }) => (
  <svg viewBox="0 0 28 28" aria-hidden="true">
    <circle cx={14} cy={14} r={12} fill={fill} stroke="#3a2f28" strokeWidth={1.5} />
    <text
      x={14}
      y={19}
      textAnchor="middle"
      fontSize={13}
      fontFamily="Times New Roman, serif"
      fontWeight="bold"
      fill="#fff"
    >
      {letter}
    </text>
  </svg>
)

// ---- the plans row: the buildings that are not built, and the settlements of the player ---------------------------

type TrayProps = {
  buildings: string[]
  settlements: string[]
  fill: string
  // the level of detail of each tile picture that the page has
  lodOf: (tile: string) => number | undefined
  chosen?: string
  open: boolean
  onToggle: () => void
  onPlan: (code: string, pinned: boolean) => void
  onLeave: () => void
  turn: ReactNode
}

export const PlanPicture = ({ code, lod }: { code: string; lod?: number }) => {
  const { tile, name } = infoOf(code)
  return (
    <svg viewBox="0 96 256 288" role="img" aria-label={name}>
      {tile && lod !== undefined ? (
        <>
          <use href={`#t${lod}-${tile}-ground`} />
          <use href={`#t${lod}-${tile}-object`} />
        </>
      ) : (
        <text x={128} y={300} textAnchor="middle" fontSize={30} fontFamily="Times New Roman, serif" fill="#3a2f28">
          {name}
        </text>
      )}
    </svg>
  )
}

export const Tray = ({
  buildings,
  settlements,
  fill,
  lodOf,
  chosen,
  open,
  onToggle,
  onPlan,
  onLeave,
  turn,
}: TrayProps) => {
  const plan = (code: string) => (
    <button
      key={code}
      type="button"
      className={names(classes.plan, code === chosen && classes.chosen)}
      style={{ color: fill }}
      title={infoOf(code).name}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onPlan(code, false)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onLeave()}
      onClick={() => onPlan(code, true)}
    >
      <PlanPicture code={code} lod={lodOf(infoOf(code).tile ?? '')} />
    </button>
  )
  return (
    <div className={names(classes.glass, classes.tray, !open && classes.closed)}>
      <h2>
        <span>
          Plans: {buildings.length} buildings, {settlements.length} settlements
        </span>
        <button type="button" className={classes.link} onClick={onToggle}>
          {open ? 'Hide' : 'Show'}
        </button>
        <span className={classes.turn}>{turn}</span>
      </h2>
      <div className={classes.row}>
        {map(plan, buildings)}
        {settlements.length > 0 && <span className={classes.separator} />}
        {map(plan, settlements)}
      </div>
    </div>
  )
}
