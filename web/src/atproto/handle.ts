import { find, flatten, map, startsWith } from 'ramda'

// A handle is a domain name. Its owner shows which DID it is for in one of two places:
// a DNS TXT record at _atproto.<handle>, or a file at https://<handle>/.well-known/atproto-did

const DID_PREFIX = 'did='
const DID = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%-]+)$/
// labels of letters, digits and hyphens, and a last label that starts with a letter
const HANDLE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/
// names that are not on the public internet
const RESERVED = /\.(local|localhost|internal|arpa|invalid|example|test|onion|alt)$/

export const normalizeHandle = (handle: string): string => handle.trim().replace(/^@/, '').toLowerCase()

export const isHandle = (handle: string): boolean =>
  handle.length <= 253 && HANDLE.test(handle) && !RESERVED.test(handle)

export const isDid = (did: string): boolean => DID.test(did)

export const dnsName = (handle: string): string => `_atproto.${handle}`

export const wellKnownUrl = (handle: string): string => `https://${handle}/.well-known/atproto-did`

/** The DID in the TXT records of a handle. A TXT record can come in parts. */
export const didOfTxt = (records: string[][]): string | undefined => {
  const values = map((parts: string[]) => parts.join(''), records)
  const did = find(startsWith(DID_PREFIX), flatten(values))?.slice(DID_PREFIX.length)
  return did !== undefined && isDid(did) ? did : undefined
}

export const didOfText = (text: string): string | undefined => (isDid(text.trim()) ? text.trim() : undefined)
