import { CONSTELLATION } from './backlinks'
import { JETSTREAM } from './live'
import { PLC_DIRECTORY } from './source'

// The services of the atproto network that the website reads. The defaults are the public ones.
// A developer can point them to a local test network.
export const PLC_URL = process.env.NEXT_PUBLIC_ATPROTO_PLC ?? PLC_DIRECTORY
export const INDEX_URL = process.env.NEXT_PUBLIC_ATPROTO_INDEX ?? CONSTELLATION
export const STREAM_URL = process.env.NEXT_PUBLIC_ATPROTO_STREAM ?? JETSTREAM
// where the sign-in form resolves a handle. With no value, the route of this website.
export const HANDLE_RESOLVER = process.env.NEXT_PUBLIC_ATPROTO_HANDLE_RESOLVER
// a test PDS on the computer of a developer has no TLS
export const ALLOW_HTTP = process.env.NEXT_PUBLIC_ATPROTO_ALLOW_HTTP === 'true'
