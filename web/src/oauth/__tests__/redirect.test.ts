import { describe as d, it as test, expect } from '../../testHelpers'
import { isAllowedRedirectUri } from '../config'

d('isAllowedRedirectUri', () => {
  test('accepts https', () => expect(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true))
  test('accepts http on localhost', () => expect(isAllowedRedirectUri('http://localhost:6274/callback')).toBe(true))
  test('accepts http on 127.0.0.1', () => expect(isAllowedRedirectUri('http://127.0.0.1:33418/')).toBe(true))
  test('accepts a reverse-domain app scheme', () =>
    expect(isAllowedRedirectUri('com.kennerspiel.app:/oauth')).toBe(true))
  test('refuses plain http', () => expect(isAllowedRedirectUri('http://example.com/callback')).toBe(false))
  test('refuses javascript', () => expect(isAllowedRedirectUri('javascript:alert(1)')).toBe(false))
  test('refuses data', () => expect(isAllowedRedirectUri('data:text/html,hi')).toBe(false))
  test('refuses a scheme without a dot', () => expect(isAllowedRedirectUri('myapp:/oauth')).toBe(false))
  test('refuses text that is not a URL', () => expect(isAllowedRedirectUri('not a url')).toBe(false))
})
