'use client'

import { shortDid, useHandle } from '@/context/AtprotoContext'

// the name of an account: its handle when the network gives one, else the start of its DID
export const Who = ({ did }: { did: string }) => {
  const handle = useHandle(did)
  return <span title={did}>{handle ? `@${handle}` : shortDid(did)}</span>
}
