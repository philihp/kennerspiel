import { NextResponse } from 'next/server'
import { backlinks } from '@/atproto/backlinks'
import { ALLOW_HTTP, INDEX_URL, PLC_URL } from '@/atproto/env'
import { Links } from '@/atproto/game'
import { isPublicUrl } from '@/atproto/guard'
import { createSource, httpJson, Source } from '@/atproto/source'

// How the routes of /api/at read the atproto network. The routes keep nothing: each request reads the public
// records again. The server reads only public addresses (see guard.ts).

const TIMEOUT_MS = 8000

// a test network on the computer of a developer has no TLS and no domain names
const reads = (url: string): boolean => ALLOW_HTTP || isPublicUrl(url)

const guarded: typeof fetch = (url, init) =>
  reads(String(url))
    ? fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
    : Promise.reject(new Error(`${String(url)} is not a public address`))

/** A reader of the network for one request. */
export const reader = (): { source: Source; links?: Links } => {
  const http = httpJson(guarded)
  return { source: createSource({ http, plc: PLC_URL }), links: INDEX_URL ? backlinks(http, INDEX_URL) : undefined }
}

export const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }

export const failure = (status: number, error: string, message: string) =>
  NextResponse.json({ error, message }, { status, headers })

const MAX_SEED = 100000

/** The seed of the START command that a view offers. */
export const newSeed = (): number => Math.floor(Math.random() * MAX_SEED)
