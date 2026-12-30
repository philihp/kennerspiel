'use client'

import { FormEvent, useState } from 'react'
import { useAtprotoContext } from '@/context/AtprotoContext'
import { Who } from './who'

const SignIn = () => {
  const { signIn, error } = useAtprotoContext()
  const [account, setAccount] = useState('')
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    // when the sign-in starts, the browser goes to the PDS of the account
    await signIn(account.trim().replace(/^@/, ''))
    setBusy(false)
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: 'inline' }}>
      <label>
        Sign in with your atproto handle{' '}
        <input
          name="account"
          type="text"
          placeholder="you.bsky.social"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={account}
          onChange={(event) => setAccount(event.target.value)}
        />
      </label>{' '}
      <button type="submit" disabled={busy || account.trim() === ''}>
        Sign in
      </button>
      {error && <span role="alert"> {error}</span>}
    </form>
  )
}

export const Account = () => {
  const { status, did, signOut } = useAtprotoContext()
  if (status === 'loading') return <>…</>
  if (did === undefined) return <SignIn />
  return (
    <>
      <Who did={did} />{' '}
      <button type="button" onClick={signOut}>
        Sign out
      </button>
    </>
  )
}
