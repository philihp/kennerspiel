import { resolveTxt } from 'node:dns/promises'
import { NextRequest, NextResponse } from 'next/server'
import { didOfText, didOfTxt, dnsName, isHandle, normalizeHandle, wellKnownUrl } from '@/atproto/handle'

// A browser cannot read DNS, thus the sign-in form asks this route for the DID of a handle.
// The website has its own resolver so that it does not send each handle to a server of a third party.

const TIMEOUT_MS = 3000

const fromDns = (handle: string): Promise<string | undefined> =>
  resolveTxt(dnsName(handle))
    .then(didOfTxt)
    .catch(() => undefined)

const fromWellKnown = (handle: string): Promise<string | undefined> =>
  fetch(wellKnownUrl(handle), { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
    .then((response) => (response.ok ? response.text() : ''))
    .then(didOfText)
    .catch(() => undefined)

const failure = (status: number, error: string, message: string) =>
  NextResponse.json({ error, message }, { status, headers: { 'access-control-allow-origin': '*' } })

export const GET = async (request: NextRequest) => {
  const handle = normalizeHandle(request.nextUrl.searchParams.get('handle') ?? '')
  if (!isHandle(handle)) return failure(400, 'InvalidRequest', 'The handle must be a domain name.')
  const did = (await fromDns(handle)) ?? (await fromWellKnown(handle))
  return did === undefined
    ? failure(400, 'HandleNotFound', `No DID was found for ${handle}.`)
    : NextResponse.json({ did }, { headers: { 'access-control-allow-origin': '*' } })
}
