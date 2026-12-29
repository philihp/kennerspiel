import { addIndex, map } from 'ramda'
import { ReactNode } from 'react'
import { useInstanceContext } from '@/context/InstanceContext'
import { symbols } from './rondel'
import { RondelYield, rondelYields } from './yields'
import styles from './yieldBadge.module.css'

const label = ({ token, amount }: RondelYield): string => `${symbols[token]} ${amount}`

interface Props {
  id: string
}

const useRondelYields = (id?: string): RondelYield[] => {
  const { state } = useInstanceContext()
  return rondelYields(id, state?.rondel, state?.config)
}

export const YieldBadge = ({ id }: Props) => {
  const yields = useRondelYields(id)
  if (yields.length === 0) return null
  return (
    <span className={styles.badges}>
      {map(
        (y) => (
          <span key={y.token} className={styles.badge}>
            {label(y)}
          </span>
        ),
        yields
      )}
    </span>
  )
}

const LABEL_W = 34
const LABEL_H = 18

interface SvgProps extends Props {
  x: number
  y: number
}

// the same values for the isometric landscape, in one upright row centered on (x, y)
export const YieldBadgeSvg = ({ id, x, y }: SvgProps) => {
  const yields = useRondelYields(id)
  if (yields.length === 0) return null
  const width = yields.length * LABEL_W + 4
  return (
    <g transform={`translate(${x} ${y})`} className={styles.svg}>
      <rect x={-width / 2} y={-LABEL_H / 2} width={width} height={LABEL_H} rx={LABEL_H / 2} />
      {addIndex<RondelYield, ReactNode>(map)(
        (y, i) => (
          <text key={y.token} x={(i - (yields.length - 1) / 2) * LABEL_W} dominantBaseline="central">
            {label(y)}
          </text>
        ),
        yields
      )}
    </g>
  )
}
