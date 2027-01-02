'use client'

import { Identity, shortDid, useIdentity } from '@/context/AtprotoContext'
import styles from './who.module.css'

/** The text and the tooltip of the name of an account, for each step of the search for its handle. */
export const whoLabel =
  (did: string) =>
  ({ loading, handle }: Identity): { text: string; title: string } =>
    handle !== undefined
      ? { text: `@${handle}`, title: did }
      : { text: shortDid(did), title: loading ? `Loading the handle of ${did}` : did }

// the name of an account: its handle when the network gives one, else the start of its DID
export const Who = ({ did }: { did: string }) => {
  const identity = useIdentity(did)
  const { text, title } = whoLabel(did)(identity)
  return (
    <span title={title} aria-busy={identity.loading} className={identity.loading ? styles.loading : undefined}>
      {text}
    </span>
  )
}
