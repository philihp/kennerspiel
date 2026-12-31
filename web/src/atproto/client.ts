import { GAME, MOVE } from './records'

// The website is an OAuth client of the PDS of each person. The identifier of a client in atproto is the URL of
// a JSON file that describes it. The PDS reads the file, thus the website needs no registration with any server.

// "atproto" gives the identity of the account. The other two let the website create game records, and nothing else:
// no access to posts, to follows, or to direct messages.
export const SCOPE = `atproto repo:${GAME}?action=create repo:${MOVE}?action=create`

export const METADATA_PATH = '/at/client-metadata.json'
export const CALLBACK_PATH = '/at/callback'

const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

const common = {
  scope: SCOPE,
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  // the browser cannot keep a secret, thus the client is public. DPoP binds each token to a key in the browser.
  token_endpoint_auth_method: 'none',
  dpop_bound_access_tokens: true,
} as const

const hosted = (origin: string) => ({
  ...common,
  client_id: `${origin}${METADATA_PATH}`,
  client_name: 'Kennerspiel',
  client_uri: origin,
  policy_uri: `${origin}/policy/privacy`,
  tos_uri: `${origin}/policy/terms`,
  redirect_uris: [`${origin}${CALLBACK_PATH}`],
  application_type: 'web',
})

// A PDS cannot read a file from the computer of a developer. For this, atproto has a client with no file: its
// identifier is "http://localhost" with its settings in the query, and it returns to the loopback IP address.
const loopback = (origin: string) => {
  const redirect = `${origin.replace('localhost', '127.0.0.1')}${CALLBACK_PATH}`
  return {
    ...common,
    client_id: `http://localhost?${new URLSearchParams({ scope: SCOPE, redirect_uri: redirect })}`,
    redirect_uris: [redirect],
    application_type: 'native',
  }
}

export const NATIVE_METADATA_PATH = '/at/ios-client-metadata.json'

/** The scheme of the callback of a native app: the name of the host of the client, with its parts in reverse. */
export const nativeScheme = (origin: string): string => new URL(origin).hostname.split('.').reverse().join('.')

/** The address that the PDS sends the person back to, in the iOS app. */
export const nativeRedirect = (origin: string): string => `${nativeScheme(origin)}:/oauth`

/** The description of the iOS app as an OAuth client. A native app is a public client too. */
export const nativeClientMetadata = (origin: string) => ({
  ...common,
  client_id: `${origin}${NATIVE_METADATA_PATH}`,
  client_name: 'Kennerspiel for iOS',
  client_uri: origin,
  policy_uri: `${origin}/policy/privacy`,
  tos_uri: `${origin}/policy/terms`,
  redirect_uris: [nativeRedirect(origin)],
  application_type: 'native',
})

export type ClientMetadata = ReturnType<typeof hosted> | ReturnType<typeof loopback>

export const isLoopback = (origin: string): boolean => LOOPBACK.test(origin)

/** The description of this OAuth client, for the origin that the website is on. */
export const clientMetadata = (origin: string): ClientMetadata =>
  isLoopback(origin) ? loopback(origin) : hosted(origin)
