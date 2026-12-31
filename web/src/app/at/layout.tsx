import Link from 'next/link'
import { ReactNode } from 'react'
import { AtprotoContextProvider } from '@/context/AtprotoContext'
import { Account } from './account'

// The part of the website where a game is a tree of records on the PDS of each player.
// A person signs in with an atproto account, and the website has no database for these games.
const AtLayout = ({ children }: Readonly<{ children: ReactNode }>) => (
  <AtprotoContextProvider>
    <nav>
      <Link href="/at">Games on atproto</Link>
      {' | '}
      <Account />
    </nav>
    <hr />
    {children}
  </AtprotoContextProvider>
)

export default AtLayout
