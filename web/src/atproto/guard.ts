// The server reads addresses that come from the network: the PDS of an account is in its DID document, and
// anyone can write a DID document. Thus the server reads only public HTTPS addresses, never its own network.

const PRIVATE_NAMES = /(^|\.)(localhost|local|internal|lan|home|test|invalid|example|onion)$/i
const IPV4 = /^\d+(\.\d+){3}$/

const parse = (url: string): URL | undefined => {
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

/** A public address: HTTPS, the default port, no credentials, and a domain name (not an IP address) as its host. */
export const isPublicUrl = (url: string): boolean => {
  const parsed = parse(url)
  return (
    parsed !== undefined &&
    parsed.protocol === 'https:' &&
    parsed.port === '' &&
    parsed.username === '' &&
    parsed.password === '' &&
    parsed.hostname.includes('.') &&
    !parsed.hostname.includes(':') &&
    !IPV4.test(parsed.hostname) &&
    !PRIVATE_NAMES.test(parsed.hostname)
  )
}
