import { describe as d, it as test, expect } from '../../testHelpers'
import {
  CALLBACK_PATH,
  clientMetadata,
  isLoopback,
  METADATA_PATH,
  nativeClientMetadata,
  nativeRedirect,
  nativeScheme,
  SCOPE,
} from '../client'
import { didOfText, didOfTxt, dnsName, isDid, isHandle, normalizeHandle, wellKnownUrl } from '../handle'

const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz'

d('handle', () => {
  test('normalizeHandle removes the @ and the capital letters', () =>
    expect(normalizeHandle(' @Alice.Example.COM ')).toBe('alice.example.com'))
  test('a handle is a domain name', () => {
    expect(isHandle('alice.bsky.social')).toBe(true)
    expect(isHandle('kennerspiel.com')).toBe(true)
    expect(isHandle('alice')).toBe(false)
    expect(isHandle('alice..com')).toBe(false)
    expect(isHandle('-alice.com')).toBe(false)
    expect(isHandle('alice.com/path')).toBe(false)
    expect(isHandle('alice.123')).toBe(false)
  })
  test('a name that is not on the public internet is not a handle', () => {
    expect(isHandle('printer.local')).toBe(false)
    expect(isHandle('db.internal')).toBe(false)
    expect(isHandle('alice.test')).toBe(false)
  })
  test('an IP address is not a handle', () => expect(isHandle('127.0.0.1')).toBe(false))
  test('isDid knows the two DID methods of atproto', () => {
    expect(isDid(DID)).toBe(true)
    expect(isDid('did:web:example.com')).toBe(true)
    expect(isDid('did:key:z6Mk')).toBe(false)
    expect(isDid('did:plc:short')).toBe(false)
  })
  test('the DNS name and the file of a handle', () => {
    expect(dnsName('alice.example.com')).toBe('_atproto.alice.example.com')
    expect(wellKnownUrl('alice.example.com')).toBe('https://alice.example.com/.well-known/atproto-did')
  })
  test('didOfTxt reads the DID from the TXT records', () => {
    expect(didOfTxt([['v=spf1 -all'], [`did=${DID}`]])).toBe(DID)
    expect(didOfTxt([['did=did:plc:', 'ewvi7nxzyoun6zhxrhs64oiz']])).toBe(DID)
  })
  test('didOfTxt gives undefined when no record has a DID', () => {
    expect(didOfTxt([['v=spf1 -all']])).toBeUndefined()
    expect(didOfTxt([['did=not-a-did']])).toBeUndefined()
    expect(didOfTxt([])).toBeUndefined()
  })
  test('didOfText reads the DID from the file', () => {
    expect(didOfText(`${DID}\n`)).toBe(DID)
    expect(didOfText('<html>not found</html>')).toBeUndefined()
  })
})

d('client', () => {
  test('the scope lets the website create game records, and nothing else', () =>
    expect(SCOPE).toBe(
      'atproto repo:com.kennerspiel.ora.game?action=create repo:com.kennerspiel.ora.move?action=create'
    ))
  test('the identifier of the hosted client is the address of its description', () => {
    const metadata = clientMetadata('https://kennerspiel.com')
    expect(metadata.client_id).toBe(`https://kennerspiel.com${METADATA_PATH}`)
    expect(metadata.redirect_uris).toStrictEqual([`https://kennerspiel.com${CALLBACK_PATH}`])
    expect(metadata.application_type).toBe('web')
    expect(metadata.token_endpoint_auth_method).toBe('none')
    expect(metadata.dpop_bound_access_tokens).toBe(true)
  })
  test('a developer gets the loopback client', () => {
    expect(isLoopback('http://localhost:3000')).toBe(true)
    expect(isLoopback('http://127.0.0.1:3000')).toBe(true)
    expect(isLoopback('https://kennerspiel.com')).toBe(false)
    expect(isLoopback('http://localhost.evil.com')).toBe(false)
    const metadata = clientMetadata('http://localhost:3000')
    expect(metadata.client_id.startsWith('http://localhost?')).toBe(true)
    expect(metadata.redirect_uris).toStrictEqual(['http://127.0.0.1:3000/at/callback'])
    expect(new URL(metadata.client_id).searchParams.get('scope')).toBe(SCOPE)
  })
  test('the callback of a native app has the name of the host in reverse as its scheme', () => {
    expect(nativeScheme('https://kennerspiel.com')).toBe('com.kennerspiel')
    expect(nativeScheme('https://www.kennerspiel.com')).toBe('com.kennerspiel.www')
    expect(nativeRedirect('https://kennerspiel.com')).toBe('com.kennerspiel:/oauth')
  })
  test('the iOS app is a native public client', () => {
    const metadata = nativeClientMetadata('https://kennerspiel.com')
    expect(metadata.client_id).toBe('https://kennerspiel.com/at/ios-client-metadata.json')
    expect(metadata.application_type).toBe('native')
    expect(metadata.redirect_uris).toStrictEqual(['com.kennerspiel:/oauth'])
    expect(metadata.scope).toBe(SCOPE)
    expect(metadata.token_endpoint_auth_method).toBe('none')
    expect(metadata.dpop_bound_access_tokens).toBe(true)
  })
})
