import Image from 'next/image'
import { CSSProperties, ReactNode } from 'react'
import { map } from 'ramda'
import { GOODS, Info, isPrior, seatOfClergy, TERRAIN } from './info'
import classes from './town.module.css'

// The details of one thing of the town: the name at the top centre, a fact in each corner of the box of its
// diamond, a short text below, and the one button that does the action. All of it is on frosted glass.

export type Action = {
  label: string
  // no function: the button shows why the action is not possible now
  run?: () => void
  // the colour of the owner, when the building is of a different player
  seal?: string
}

const INK = '#3a2f28'

export const Good = ({ code, size = 20 }: { code: string; size?: number }) => (
  <Image
    alt={code}
    title={code}
    className={classes.good}
    src={`https://hathora-et-labora.s3-us-west-2.amazonaws.com/${code}.jpg`}
    width={size}
    height={size}
  />
)

const Shield = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 2 4 5v6c0 5 3.4 9.2 8 11 4.600-1.800 8-6 8-11V5z"
      fill="#d9b44a"
      stroke={INK}
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
  </svg>
)

const House = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 11 12 3l9 8v10H3z" fill="#b4432f" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
    <path d="M10 21v-6h4v6" fill="#f4e8c8" stroke={INK} strokeWidth={1.4} />
  </svg>
)

const Food = () => (
  <svg viewBox="0 0 24 24" role="img" aria-label="food">
    <title>food</title>
    <path d="M3 14c0-5 4-8 9-8s9 3 9 8v3H3z" fill="#d9a05b" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
    <path d="M8 9v4M12 8v4M16 9v4" stroke={INK} strokeWidth={1.4} />
  </svg>
)

const Energy = () => (
  <svg viewBox="0 0 24 24" role="img" aria-label="energy">
    <title>energy</title>
    <path
      d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 4-5z"
      fill="#e8772e"
      stroke={INK}
      strokeWidth={1.6}
      strokeLinejoin="round"
    />
  </svg>
)

const Terrain = ({ land }: { land: string }) => (
  <svg viewBox="0 0 24 24" role="img" aria-label={TERRAIN[land]?.name}>
    <title>{TERRAIN[land]?.name}</title>
    <path
      d="M12 5 23 12 12 19 1 12z"
      fill={TERRAIN[land]?.fill}
      stroke={INK}
      strokeWidth={1.4}
      strokeLinejoin="round"
    />
    {land === 'H' && <path d="M7 13q5-8 10 0" fill="none" stroke={INK} strokeWidth={1.3} />}
    {land === 'M' && <path d="M7 14l5-7 5 7" fill="none" stroke={INK} strokeWidth={1.3} />}
  </svg>
)

const Person = ({ clergy }: { clergy: string }) => {
  const label = `${isPrior(clergy) ? 'Prior' : 'Lay brother'} of ${seatOfClergy(clergy)?.name}`
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label={label}>
      <title>{label}</title>
      <path d="M5 22q0-11 7-12 7 1 7 12z" fill={seatOfClergy(clergy)?.fill} stroke={INK} strokeWidth={1.5} />
      <circle cx={12} cy={6} r={4} fill="#f1d3b0" stroke={INK} strokeWidth={1.5} />
    </svg>
  )
}

const Seal = ({ fill }: { fill: string }) => (
  <svg viewBox="0 0 28 28" aria-hidden="true">
    <circle cx={14} cy={14} r={12} fill={fill} stroke={INK} strokeWidth={1.2} strokeDasharray="3 1.500" />
    <circle cx={14} cy={14} r={9} fill={fill} stroke={INK} strokeWidth={1.2} />
    <path
      d="M10 14.500l3 3 5.500-6.500"
      fill="none"
      stroke={INK}
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const costIcon = (good: string): ReactNode => {
  if (good === 'food') return <Food />
  if (good === 'energy') return <Energy />
  return <Good code={GOODS[good] ?? good} />
}

export const Cost = ({ cost }: { cost: [string, number][] }) =>
  cost.length === 0 ? (
    <>Free</>
  ) : (
    <>
      {map(
        ([good, amount]) => (
          <span key={good} className={classes.amount} title={`${amount} ${good}`}>
            {amount}
            {costIcon(good)}
          </span>
        ),
        cost
      )}
    </>
  )

type Corners = { topLeft?: ReactNode; topRight?: ReactNode; bottomLeft?: ReactNode; bottomRight?: ReactNode }

type FrameProps = Corners & {
  style?: CSSProperties
  title: string
  // the top corners hold a list, from top to bottom
  lists?: boolean
  text?: string
  action?: Action
  // a pinned frame shows the button. A frame that only follows the mouse does not.
  pinned: boolean
}

const glass = (...names: string[]) => [classes.glass, ...names].join(' ')

export const Frame = ({
  style,
  title,
  lists,
  topLeft,
  topRight,
  bottomLeft,
  bottomRight,
  text,
  action,
  pinned,
}: FrameProps) => (
  <div className={classes.overlay} style={style}>
    <div className={glass(classes.name)}>{title}</div>
    {topLeft && <div className={glass(classes.corner, classes.tl, lists ? classes.list : '')}>{topLeft}</div>}
    {topRight && <div className={glass(classes.corner, classes.tr, lists ? classes.list : '')}>{topRight}</div>}
    {bottomLeft && <div className={glass(classes.corner, classes.bl)}>{bottomLeft}</div>}
    {bottomRight && <div className={glass(classes.corner, classes.br)}>{bottomRight}</div>}
    <div className={classes.below}>
      {text && <div className={glass(classes.text)}>{text}</div>}
      {pinned && action && (
        <button type="button" className={classes.go} disabled={action.run === undefined} onClick={action.run}>
          {action.seal && <Seal fill={action.seal} />}
          {action.label}
        </button>
      )}
    </div>
  </div>
)

type BuildingProps = Pick<FrameProps, 'style' | 'action' | 'pinned'> & {
  info: Info
  // a building on the land: the clergyman on it, and the value of a settlement with the cells next to it
  built?: { clergy?: string; value?: number }
}

export const BuildingFrame = ({ info, built, ...frame }: BuildingProps) => (
  <Frame
    {...frame}
    title={info.name}
    lists={built === undefined}
    text={info.action}
    topLeft={
      built === undefined ? (
        <Cost cost={info.cost} />
      ) : (
        built.clergy && (
          <>
            <Person clergy={built.clergy} />
            {isPrior(built.clergy) ? 'Prior' : ''}
          </>
        )
      )
    }
    topRight={built === undefined && map((land) => <Terrain key={land} land={land} />, info.terrain)}
    bottomLeft={
      !info.feature && (
        <span className={classes.amount} title="Shield points">
          <Shield />
          {info.shield}
        </span>
      )
    }
    bottomRight={
      !info.feature && (
        <span
          className={classes.amount}
          title={built?.value === undefined ? 'Dwelling points' : 'Dwelling points now, with the cells next to it'}
        >
          <House />
          {built?.value ?? info.dwelling}
          {built?.value !== undefined && <small>now</small>}
        </span>
      )
    }
  />
)

type LotProps = Pick<FrameProps, 'style' | 'action' | 'pinned'> & {
  kind: 'district' | 'plot'
  price: number
  side?: string
}

export const LotFrame = ({ kind, price, side, ...frame }: LotProps) => (
  <Frame
    {...frame}
    title={kind === 'district' ? 'New district' : 'New plot'}
    lists
    text={
      kind === 'district'
        ? 'A row of 5 cells for your land. You choose the plains side or the hills side.'
        : `2 x 2 cells on the ${side === 'COAST' ? 'coast' : 'mountain'} side of your land.`
    }
    topLeft={
      <span className={classes.amount} title="The price now. The next one costs more.">
        {price}
        <Good code="Pn" />
      </span>
    }
    topRight={map(
      (land) => (
        <Terrain key={land} land={land} />
      ),
      kind === 'district' ? ['P', 'H'] : side === 'COAST' ? ['W', 'C'] : ['H', 'M']
    )}
  />
)
