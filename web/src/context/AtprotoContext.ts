'use client'

import type { BrowserOAuthClient, OAuthSession } from '@atproto/oauth-client-browser'
import { useRouter } from 'next/navigation'
import { createContext, createElement, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { clientMetadata } from '@/atproto/client'
import { ALLOW_HTTP, HANDLE_RESOLVER, PLC_URL } from '@/atproto/env'
import { GAME, gameRecord, MOVE, moveRecord, Node, StrongRef } from '@/atproto/records'
import { createSource, httpJson, Source } from '@/atproto/source'
import { CURRENT_RULES } from '@/atproto/rules'

// The atproto account of the person, and the two things that the website does with it:
// it reads public game records from the network, and it writes game records to the PDS of the person.
// The website has no database of its own for these games, and no server-side session.

export type Status = 'loading' | 'signedOut' | 'signedIn'

type AtprotoContextType = {
  status: Status
  did?: string
  error?: string
  source: Source
  /** Starts the sign-in at the PDS of an account. `account` is a handle, a DID, or the URL of a PDS. */
  signIn: (account: string) => Promise<void>
  signOut: () => Promise<void>
  /** Writes the first record of a game. */
  createGame: (command: string) => Promise<Node>
  /** Writes a reply to a record of a game. */
  reply: (root: StrongRef, parent: StrongRef, command: string) => Promise<Node>
}

type Boot = { client: BrowserOAuthClient; session?: OAuthSession; returnTo?: string }

const CREATE_RECORD = '/xrpc/com.atproto.repo.createRecord'

// the OAuth client reads the result of a sign-in from the URL, thus it must start only one time for each page load
let booted: Promise<Boot> | undefined

// called when the PDS ends the session, or when the person signs out in another tab
const whenSessionEnds = new Set<() => void>()

const start = async (): Promise<Boot> => {
  // the client of a developer returns to the loopback IP address, and a browser keeps the keys for each origin
  if (window.location.hostname === 'localhost') {
    window.location.hostname = '127.0.0.1'
    return new Promise(() => {})
  }
  const { BrowserOAuthClient } = await import('@atproto/oauth-client-browser')
  const client = new BrowserOAuthClient({
    clientMetadata: clientMetadata(window.location.origin) as never,
    handleResolver: HANDLE_RESOLVER ?? window.location.origin,
    plcDirectoryUrl: PLC_URL,
    allowHttp: ALLOW_HTTP,
    onSessionDeleted: () => whenSessionEnds.forEach((listener) => listener()),
  })
  const result = await client.init().catch((error: unknown) => {
    console.error(error)
    return undefined
  })
  return { client, session: result?.session, returnTo: result?.state ?? undefined }
}

const boot = (): Promise<Boot> => (booted ??= start())

const now = (): string => new Date().toISOString()

const write = async (session: OAuthSession, collection: string, record: { command: string; createdAt: string }) => {
  const response = await session.fetchHandler(CREATE_RECORD, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ repo: session.did, collection, record }),
  })
  if (!response.ok) throw new Error(`The PDS refused the record (${response.status}): ${await response.text()}`)
  const { uri, cid } = (await response.json()) as StrongRef
  return { uri, cid, did: session.did, ...record }
}

const AtprotoContext = createContext<AtprotoContextType>({} as AtprotoContextType)

export const AtprotoContextProvider = ({ children }: { children: ReactNode | ReactNode[] }) => {
  const router = useRouter()
  const source = useMemo(() => createSource({ http: httpJson((...args) => fetch(...args)), plc: PLC_URL }), [])
  const [status, setStatus] = useState<Status>('loading')
  const [session, setSession] = useState<OAuthSession>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let current = true
    const forget = () => {
      setSession(undefined)
      setStatus('signedOut')
    }
    whenSessionEnds.add(forget)
    boot()
      .then(({ session: restored, returnTo }) => {
        if (!current) return
        setSession(restored)
        setStatus(restored ? 'signedIn' : 'signedOut')
        // a sign-in returns to the callback page. `returnTo` is the page where the person started it.
        // only a path on this website, and not the callback page itself
        if (returnTo?.startsWith('/') && !returnTo.startsWith('//') && !returnTo.startsWith('/at/callback'))
          router.replace(returnTo)
      })
      .catch((cause: unknown) => {
        if (!current) return
        setError(String(cause))
        setStatus('signedOut')
      })
    return () => {
      current = false
      whenSessionEnds.delete(forget)
    }
  }, [router])

  const signIn = useCallback(async (account: string) => {
    setError(undefined)
    const { client } = await boot()
    // on success the browser leaves the page, and this promise does not resolve
    await client
      .signIn(account, { state: `${window.location.pathname}${window.location.search}` })
      .then(() => undefined)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
  }, [])

  const signOut = useCallback(async () => {
    await session?.signOut().catch(console.error)
    setSession(undefined)
    setStatus('signedOut')
  }, [session])

  const createGame = useCallback(
    async (command: string): Promise<Node> => {
      if (session === undefined) throw new Error('Sign in to make a game.')
      return source.learn(await write(session, GAME, gameRecord(command, now(), CURRENT_RULES)))
    },
    [session, source]
  )

  const reply = useCallback(
    async (root: StrongRef, parent: StrongRef, command: string): Promise<Node> => {
      if (session === undefined) throw new Error('Sign in to reply.')
      return source.learn(await write(session, MOVE, moveRecord(command, now(), root, parent)))
    },
    [session, source]
  )

  const value: AtprotoContextType = { status, did: session?.did, error, source, signIn, signOut, createGame, reply }
  return createElement(AtprotoContext.Provider, { value }, children)
}

export const useAtprotoContext = () => useContext(AtprotoContext)

const RESOLVE_HANDLE = '/xrpc/com.atproto.identity.resolveHandle'

// for each account, its confirmed handle
const handles = new Map<string, Promise<string | undefined>>()

const didOfHandle = (handle: string): Promise<string | undefined> =>
  fetch(`${HANDLE_RESOLVER ?? window.location.origin}${RESOLVE_HANDLE}?${new URLSearchParams({ handle })}`)
    .then((response) => (response.ok ? response.json() : {}))
    .then(({ did }: { did?: string }) => did)

// An account names its handle in its DID document, and an account can write any name there.
// Thus the website shows a handle only when the handle also names the account.
const confirmedHandle = (source: Source, did: string): Promise<string | undefined> => {
  const known = handles.get(did)
  if (known !== undefined) return known
  const found = source
    .identity(did)
    .then(async ({ handle }) => (handle !== undefined && (await didOfHandle(handle)) === did ? handle : undefined))
    .catch(() => undefined)
  handles.set(did, found)
  return found
}

/** What the website knows of the handle of an account. `loading` is true while the network has not answered. */
export type Identity = { loading: boolean; handle?: string }

/** The handle of an account, for display. The handle is undefined until the network confirms it. */
export const useIdentity = (did?: string): Identity => {
  const { source } = useAtprotoContext()
  const [found, setFound] = useState<{ did: string; handle?: string }>()
  useEffect(() => {
    if (did === undefined || source === undefined) return
    let current = true
    void confirmedHandle(source, did).then((handle) => current && setFound({ did, handle }))
    return () => {
      current = false
    }
  }, [did, source])
  return found?.did === did ? { loading: false, handle: found?.handle } : { loading: did !== undefined }
}

/** A short name for an account: its handle, or the end of its DID. */
export const shortDid = (did: string): string => did.replace(/^did:[a-z]+:/, '').slice(0, 12)
