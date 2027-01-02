'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { FormEvent, useState } from 'react'
import { Status, useAtprotoContext } from '@/context/AtprotoContext'
import { Who } from '../at/who'
import styles from './header.module.css'
import { Login } from './login'
import { Settings } from './settings'

const AtprotoSignIn = () => {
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
    <form onSubmit={handleSubmit}>
      <label htmlFor="atproto-handle">Handle</label>
      <input
        id="atproto-handle"
        name="account"
        type="text"
        placeholder="you.bsky.social"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={account}
        onChange={(event) => setAccount(event.target.value)}
      />
      <button className="primary" type="submit" disabled={busy || account.trim() === ''}>
        Sign in with atproto
      </button>
      {error && <span role="alert"> {error}</span>}
    </form>
  )
}

const AtprotoAccount = () => {
  const { status, did, signOut } = useAtprotoContext()
  return (
    <section>
      <h2>With ATProto</h2>
      <p>Your games are records in your own data store. Use a Bluesky handle or a handle on a different PDS.</p>
      {status === 'loading' && (
        <p aria-busy="true" className={styles.loading}>
          Loading your atproto account…
        </p>
      )}
      {status !== 'loading' && did === undefined && <AtprotoSignIn />}
      {did !== undefined && (
        <p>
          You are <Who did={did} />.{' '}
          <button type="button" onClick={signOut}>
            Sign out
          </button>
        </p>
      )}
    </section>
  )
}

const ServerAccount = ({ server }: { server?: string }) => (
  <section>
    <h2>
      With a <span className={styles.server}>Kennerspiel account</span>
    </h2>
    <p>Legacy interface where your games are stored in the database of this server.</p>
    {server === undefined && (
      <p>
        <Login /> with your email and password, or <Link href="/account/register">register</Link> a new account.
      </p>
    )}
    {server !== undefined && (
      <p>
        You are {server}. <Settings />
      </p>
    )}
  </section>
)

type Label = 'Loading…' | 'Sign in' | 'Accounts'

/**
 * The words on the menu button. The server knows its own login before the page shows, but the browser restores
 * the atproto session after it. Thus the button says that it loads only while it knows of neither account.
 */
export const accountsLabel = (status: Status, did?: string, server?: string): Label =>
  did !== undefined || server !== undefined ? 'Accounts' : status === 'loading' ? 'Loading…' : 'Sign in'

type Props = {
  /** the name of the account in the database of this server, when the person is logged in */
  server?: string
}

// There are two platforms, and a person can have an account on one or on the two.
// One button opens one menu that shows the two side by side.
export const Accounts = ({ server }: Props) => {
  const path = usePathname()
  const { did, status } = useAtprotoContext()
  // the menu is open only on the page where the person opened it, thus a click on a link closes it
  const [openOn, setOpenOn] = useState<string>()
  const open = openOn === path
  const label = accountsLabel(status, did, server)

  return (
    <>
      {did !== undefined && (
        <span className={styles.chip}>
          <span className={styles.atproto}>atproto</span>
          <Who did={did} />
        </span>
      )}
      {server !== undefined && (
        <span className={styles.chip}>
          <span className={styles.server}>This server</span>
          {server}
        </span>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls="accounts"
        aria-busy={label === 'Loading…'}
        onClick={() => setOpenOn(open ? undefined : path)}
      >
        <span className={label === 'Loading…' ? styles.loading : undefined}>{label}</span>
      </button>
      {open && (
        <div id="accounts" className={styles.panel}>
          <AtprotoAccount />
          <ServerAccount server={server} />
        </div>
      )}
    </>
  )
}
