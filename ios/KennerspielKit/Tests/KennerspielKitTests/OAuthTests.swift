import Foundation
import Testing
@testable import KennerspielKit

@Suite("Sign in")
struct OAuthTests {
    let flow = OAuthFlow(issuer: URL(string: "https://kennerspiel.com")!)

    @Test func usesThePKCEExampleOfTheRFC() {
        // RFC 7636 appendix B
        #expect(PKCE.challenge(for: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    }

    @Test func makesTheAuthorizeURL() throws {
        let url = flow.authorizeURL(clientId: "mcp_1", challenge: "ch", state: "st")
        let items = try #require(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems)
        let value = { (name: String) in items.first { $0.name == name }?.value }
        #expect(url.path == "/authorize")
        #expect(value("redirect_uri") == "com.kennerspiel.app:/oauth")
        #expect(value("code_challenge_method") == "S256")
        #expect(flow.callbackScheme == "com.kennerspiel.app")
    }

    @Test func readsTheCallback() throws {
        let good = URL(string: "com.kennerspiel.app:/oauth?code=abc&state=st")!
        #expect(try OAuthFlow.code(from: good, expectedState: "st") == "abc")
        #expect(throws: OAuthError.stateMismatch) { try OAuthFlow.code(from: good, expectedState: "other") }
        let refused = URL(string: "com.kennerspiel.app:/oauth?error=access_denied&state=st")!
        #expect(throws: OAuthError.refused("access_denied")) { try OAuthFlow.code(from: refused, expectedState: "st") }
    }

    @Test func encodesTheTokenForm() throws {
        let request = flow.tokenRequest(clientId: "mcp_1", code: "a/b", verifier: "v")
        let body = String(data: try #require(request.httpBody), encoding: .utf8)
        #expect(body == "grant_type=authorization_code&code=a%2Fb&redirect_uri=com.kennerspiel.app%3A%2Foauth&client_id=mcp_1&code_verifier=v")
    }
}
