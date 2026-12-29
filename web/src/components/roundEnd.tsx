import { ErectionEnum, Flower } from 'hathora-et-labora-game/dist/types'
import { filter, includes, isEmpty, map } from 'ramda'
import { useState } from 'react'
import { LucideX } from 'lucide-react'
import { Modal } from './modal'
import { Erection } from './erection'
import { FlowStep } from './flowSteps'

const TOKENS = {
  grape: 'The 🍇 grape token goes on the wheel at zero',
  stone: 'The 🪨 stone token goes on the wheel at zero',
  joker: 'The 🃏 joker token goes on the wheel at zero',
}

const isToken = (id: Flower['introduced'][number]): id is keyof typeof TOKENS => includes(id, Object.keys(TOKENS))

const NewBuildings = ({ buildings }: { buildings: ErectionEnum[] }) => {
  const [open, setOpen] = useState(false)
  const handleClose = () => setOpen(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} style={{ fontSize: 'inherit' }}>
        🏘️ {buildings.length} new buildings
      </button>
      <Modal closeModal={handleClose} openModal={open}>
        <form method="dialog" style={{ textAlign: 'right' }}>
          <button type="button" className="primary" onClick={handleClose}>
            <LucideX size={16} />
          </button>
        </form>
        <div>These buildings will be made available to be built</div>
        {map(
          (id) => (
            <Erection key={id} id={id} />
          ),
          buildings
        )}
      </Modal>
    </>
  )
}

// what occurs automatically between two turns, such as at the end of a round
export const RoundEnd = ({ title, events, introduced }: Omit<FlowStep, 'turns'>) => {
  const tokens = filter(isToken, introduced)
  const buildings = filter((id) => !isToken(id), introduced) as ErectionEnum[]
  return (
    <div style={{ margin: '6px 0', padding: '4px 6px', borderLeft: '3px solid #b3b3b3', fontSize: 'x-small' }}>
      <strong>{title}</strong>
      <ul style={{ margin: 0, paddingLeft: 14 }}>
        {map(
          (event) => (
            <li key={event}>{event}</li>
          ),
          events
        )}
        {map(
          (token) => (
            <li key={token}>{TOKENS[token]}</li>
          ),
          tokens
        )}
        {!isEmpty(buildings) && (
          <li>
            <NewBuildings buildings={buildings} />
          </li>
        )}
      </ul>
    </div>
  )
}
