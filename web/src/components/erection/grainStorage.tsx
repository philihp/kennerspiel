import { useInstanceContext } from '@/context/InstanceContext'
import { Modal } from '../modal'
import { match, P } from 'ts-pattern'
import { map } from 'ramda'
import { useState } from 'react'
import { BuildingEnum } from 'hathora-et-labora-game/dist/types'
import { partiallyUsed } from './util'
import { ItemList } from '../itemList'

import classes from './index.module.css'

const id = BuildingEnum.GrainStorage

export const GrainStorage = () => {
  const { setPartial, addPartial, controls } = useInstanceContext()
  const [open, setOpen] = useState(partiallyUsed([id], controls?.partial))

  const handleClose = () => {
    setPartial(['USE'])
    setOpen(false)
  }

  const sendPartial = (param: string) => () => {
    addPartial(param)
    setOpen(false)
  }

  const button = (completion: string) =>
    match(completion)
      .with('', () => (
        <li key={completion}>
          <button className="primary" onClick={sendPartial('')}>
            <i>Skip</i>
          </button>
        </li>
      ))
      .with(P.any, (param) => (
        <li key={completion}>
          <button className="primary" onClick={sendPartial(param)}>
            <ItemList items={param} />
          </button>
        </li>
      ))
      .otherwise(() => undefined)

  const options = controls?.completion ?? []

  return (
    <Modal title="Grain Storage" openModal={open} closeModal={handleClose}>
      <ul className={classes.modal}>{map(button)(options)}</ul>
    </Modal>
  )
}
