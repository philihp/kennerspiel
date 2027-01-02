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
// the room around the cards for their shadow: the same soft shadow as the wheel picture has
const EDGE = 9
// the soft lines of the picture of the production wheel
const SOFT = '#b3b3b3'
const CARD = { w: 136, h: 108 }
// one cell of land on a card, with a small mark for a forest, a moor, a hill or a mountain
const LAND_FILL: Record<string, string> = {
  plains: '#9cc968',
  forest: '#84b65a',
  moor: '#9a9458',
  hillside: '#93b566',
  mountain: '#aba695',
  water: '#74b4d2',
  coast: '#e8d6a2',
}
const MARKS: Record<string, (x: number, y: number) => ReactNode> = {
  forest: (x, y) => <path d={`M${x} ${y - 9}l3.6 8h-7.2Z`} fill="#3f7a4a" stroke={SOFT} strokeWidth={0.5} />,
  moor: (x, y) => <ellipse cx={x} cy={y} rx={5} ry={2.2} fill="#5f5a3a" />,
  hillside: (x, y) => <path d={`M${x - 6} ${y + 1.5}q6 -9 12 0Z`} fill="#7c9c54" stroke={SOFT} strokeWidth={0.5} />,
  mountain: (x, y) => <path d={`M${x - 6} ${y + 2}l6 -12l6 12Z`} fill="#d8d3c6" stroke={SOFT} strokeWidth={0.5} />,
}
// cells[i][c]: a larger column goes up and to the left, a larger row goes down and to the left, as in the town
const Cells = ({ x, y, cells }: { x: number; y: number; cells: string[][] }) => (
  <>
    {cells.flatMap((row, i) =>
      indexed((land, c) => {
        const [cx, cy] = [x - 14 * c - 14 * i, y - 7 * c + 7 * i]
        return (
          <g key={`${i},${c}`}>
            <path d={`M${cx} ${cy - 7}l14 7l-14 7l-14 -7Z`} fill={LAND_FILL[land]} stroke={SOFT} strokeWidth={0.6} />
            {MARKS[land]?.(cx, cy)}
          </g>
        )
      }, row)
    )}
  </>
)
// A card of land has two sides, and the buyer chooses one: the same cells as the engine gives for each side.
const SIDES = {
  district: [
    { name: 'Plains side', x: 120, y: 52, cells: [['forest', 'plains', 'plains', 'plains', 'hillside']] },
    { name: 'Hills side', x: 120, y: 96, cells: [['moor', 'forest', 'forest', 'hillside', 'hillside']] },
  ],
  plot: [
    {
      name: 'Coast side',
      x: 110,
      y: 38,
      cells: [
        ['water', 'coast'],
        ['water', 'coast'],
      ],
    },
    {
      name: 'Mountain side',
      x: 110,
      y: 82,
      cells: [
        ['hillside', 'mountain'],
        ['hillside', 'mountain'],
      ],
    },
  ],
}
const Sides = ({ kind }: { kind: 'district' | 'plot' }) => (
  <>
    {map(
      ({ name, x, y, cells }) => (
        <g key={name}>
          <Cells x={x} y={y} cells={cells} />
          <text x={8} y={y} fontSize={9.5} fill="#3a2f28">
            {name}
          </text>
        </g>
      ),
      SIDES[kind]
    )}
  </>
)
const Coin = ({ x, y, price }: { x: number; y: number; price: number }) => (
  <g>
    <circle cx={x} cy={y} r={7.5} fill="#f3dc9a" stroke={SOFT} strokeWidth={0.8} />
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
      <svg viewBox={`0 0 ${CARD.w + 2 * EDGE} ${CARD.h + 8 * STEP + 2 * EDGE}`} role="img" aria-label={said}>
        <defs>
          <filter id={`${kind}-shadow`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="3.5" />
          </filter>
        </defs>
        {indexed((price, index) => {
          // the last card is drawn first, at the back and at the top
          const back = behind - index
          return (
            <g key={index} transform={`translate(${EDGE} ${EDGE + index * STEP})`}>
              <rect width={CARD.w} height={CARD.h} rx={7} fill="black" opacity={0.2} filter={`url(#${kind}-shadow)`} />
              <rect width={CARD.w} height={CARD.h} rx={7} fill="#fcfcfc" stroke={SOFT} strokeWidth={0.8} />
              <Coin x={CARD.w - 14} y={10.5} price={price} />
              {back === 0 && (
                <>
                  <text x={9} y={14} fontSize={10.5} fontStyle="italic" fill="#3a2f28">
                    Next
                  </text>
                  <Sides kind={kind} />
                </>
              )}
            </g>
          )
        }, reverse(prices))}
        {prices.length === 0 && (
          <text x={CARD.w / 2 + EDGE} y={40} textAnchor="middle" fontSize={12} fontStyle="italic" fill="#3a2f28">
            None left
          </text>
        )}
      </svg>
    </figure>
  )
}

// the settlement round that comes next on the rondel, as the letter in the id of its marker
const NEXT_ROUND: Record<string, string> = { L: 'a', S: 'a', A: 'b', B: 'c', C: 'd', D: 'e' }

type WheelProps = { open: boolean; round?: string; districts: number[]; plots: number[] }

export const WheelPanel = ({ open, round, districts, plots }: WheelProps) => (
  <div
    className={names(classes.glass, classes.wheel, open && classes.open)}
    aria-hidden={!open}
    data-next={NEXT_ROUND[round ?? '']}
  >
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
