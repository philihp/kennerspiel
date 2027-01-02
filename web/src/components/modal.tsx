import { LucideX } from 'lucide-react'
import { ReactNode, useEffect, useRef } from 'react'
import classes from './modal.module.css'

type Params = {
  title?: string
  openModal?: boolean
  closeModal?: () => void
  close?: string
  // a class for the dialog, in addition to the class of all modals
  className?: string
  children: ReactNode | ReactNode[]
}

export const Modal = ({
  title,
  children,
  openModal = false,
  closeModal = () => {},
  close = undefined,
  className,
}: Params) => {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (dialog === null) return
    if (openModal) {
      dialog.showModal()
      dialog.addEventListener('click', ({ clientY, clientX }) => {
        const { top, height, left, width } = dialog.getBoundingClientRect()
        if (top > clientY || clientY > top + height || left > clientX || clientX > left + width) closeModal?.()
      })
    } else {
      dialog.close()
    }
  }, [openModal, closeModal])

  return (
    <dialog
      ref={ref}
      onCancel={closeModal}
      className={className ? `${classes.frameModal} ${className}` : classes.frameModal}
    >
      {title && <h1>{title}</h1>}
      {children}
      {/* last in the dialog, because showModal() puts the focus on the first button */}
      <button type="button" aria-label="Close" title="Close" className={classes.close} onClick={closeModal}>
        <LucideX size={20} />
      </button>
    </dialog>
  )
}
