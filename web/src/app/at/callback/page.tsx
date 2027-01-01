'use client'

import Link from 'next/link'
import { useAtprotoContext } from '@/context/AtprotoContext'

// The PDS sends the person back to this page after a sign-in. The atproto context reads the result from the URL,
// and then goes to the page where the person started.
const CallbackPage = () => {
  const { status, error } = useAtprotoContext()
  if (status === 'loading') return <p>Signing in…</p>
  return (
    <p>
      {error ?? (status === 'signedIn' ? 'You are signed in.' : 'The sign-in did not complete.')}{' '}
      <Link href="/games">Go to your games</Link>
    </p>
  )
}

export default CallbackPage
