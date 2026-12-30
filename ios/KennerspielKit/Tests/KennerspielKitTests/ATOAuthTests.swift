import Foundation
import Testing
@testable import KennerspielKit

let authServerJSON = #"""
{"issuer":"https://auth.test","authorization_endpoint":"https://auth.test/oauth/authorize","token_endpoint":"https://auth.test/oauth/token","pushed_authorization_request_endpoint":"https://auth.test/oauth/par","scopes_supported":["atproto"]}
"""#

let authServer = try! JSONDecoder().decode(AuthServer.self, from: Data(authServerJSON.utf8))

func tokensJSON(sub: String = alice, access: String = "access-1", refresh: String = "refresh-1", scope: String = ATClient.scope) -> String {
    #"{"access_token":"\#(access)","token_type":"DPoP","refresh_token":"\#(refresh)","sub":"\#(sub)","scope":"\#(scope)","expires_in":3600}"#
}

func form(_ request: URLRequest) -> [String: String] {
    let body = String(data: request.httpBody ?? Data(), encoding: .utf8) ?? ""
    return Dictionary(
        body.split(separator: "&").map { pair in
            let parts = pair.split(separator: "=", maxSplits: 1).map { String($0).removingPercentEncoding ?? "" }
            return (parts[0], parts.count > 1 ? parts[1] : "")
        },
        uniquingKeysWith: { _, last in last }
    )
}

@Suite("atproto sign-in: the requests")
struct ATOAuthTests {
    func response(_ status: Int = 200) -> HTTPURLResponse {
        HTTPURLResponse(url: authServer.tokenEndpoint, statusCode: status, httpVersion: "HTTP/1.1", headerFields: [:])!
    }

    @Test func usesThePKCEExampleOfTheRFC() {
        // RFC 7636 appendix B
        #expect(PKCE.challenge(for: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    }

    @Test func theClientIsAFileOnTheWebsite() {
        #expect(site.clientId == "https://kennerspiel.com/at/ios-client-metadata.json")
        // atproto: the scheme is the host of the client id in reverse, and the path has one slash.
        #expect(site.callbackScheme == "com.kennerspiel")
        #expect(site.redirectURI == "com.kennerspiel:/oauth")
        #expect(ATClient(site: URL(string: "https://preview.kennerspiel.com")!).redirectURI == "com.kennerspiel.preview:/oauth")
    }

    @Test func asksOnlyForGameRecords() {
        #expect(ATClient.scope.split(separator: " ") == [
            "atproto", "repo:com.kennerspiel.ora.game?action=create", "repo:com.kennerspiel.ora.move?action=create",
        ])
    }

    @Test func givesThePageOfAGame() {
        #expect(site.page(of: gameURI)?.absoluteString == "https://kennerspiel.com/at/did:plc:alice/com.kennerspiel.ora.game/000")
        #expect(site.page(of: "demo-lobby-1") == nil)
    }

    @Test func readsTheLinkOfAGame() {
        #expect(site.record(fromLink: " https://kennerspiel.com/at/did:plc:alice/com.kennerspiel.ora.game/000?x=1#top\n") == gameURI)
        #expect(site.record(fromLink: "https://kennerspiel.com/at/did%3Aplc%3Aalice/com.kennerspiel.ora.game/000") == gameURI)
        #expect(site.record(fromLink: gameURI) == gameURI)
        #expect(site.record(fromLink: "https://example.com/at/did:plc:alice/com.kennerspiel.ora.game/000") == nil)
        #expect(site.record(fromLink: "https://kennerspiel.com/at/alice.test/com.kennerspiel.ora.game/000") == nil)
        #expect(site.record(fromLink: "at://did:plc:alice/com.kennerspiel.ora.game") == nil)
        #expect(site.record(fromLink: "at://did:plc:alice/com.kennerspiel.ora.game//") == nil)
        #expect(site.record(fromLink: "") == nil)
    }

    @Test func findsTheServerOfAPDS() throws {
        #expect(ATOAuth.resourceURL(pds: URL(string: "https://pds.test")!).absoluteString == "https://pds.test/.well-known/oauth-protected-resource")
        #expect(ATOAuth.serverURL(issuer: "https://auth.test")?.absoluteString == "https://auth.test/.well-known/oauth-authorization-server")
        #expect(try ATOAuth.issuer(fromResource: Data(#"{"authorization_servers":["https://auth.test"]}"#.utf8)) == "https://auth.test")
        #expect(throws: ServerError.self) { try ATOAuth.issuer(fromResource: Data("{}".utf8)) }
    }

    @Test func theServerMustBeTheServerThatThePDSNamed() throws {
        #expect(try ATOAuth.server(from: Data(authServerJSON.utf8), issuer: "https://auth.test") == authServer)
        #expect(throws: OAuthError.wrongServer) { try ATOAuth.server(from: Data(authServerJSON.utf8), issuer: "https://other.test") }
        let plain = authServerJSON.replacingOccurrences(of: "https://auth.test/oauth/token", with: "http://auth.test/oauth/token")
        #expect(throws: OAuthError.wrongServer) { try ATOAuth.server(from: Data(plain.utf8), issuer: "https://auth.test") }
    }

    @Test func pushesTheParametersOfTheSignIn() {
        let request = ATOAuth.pushRequest(server: authServer, client: site, challenge: "ch", state: "st", account: alice)
        #expect(request.url == authServer.pushedAuthorizationRequestEndpoint)
        #expect(request.httpMethod == "POST")
        #expect(form(request) == [
            "client_id": "https://kennerspiel.com/at/ios-client-metadata.json",
            "response_type": "code",
            "redirect_uri": "com.kennerspiel:/oauth",
            "scope": ATClient.scope,
            "state": "st",
            "code_challenge": "ch",
            "code_challenge_method": "S256",
            "login_hint": alice,
        ])
    }

    @Test func theSignInPageNamesOnlyTheClientAndTheRequest() {
        let url = ATOAuth.authorizeURL(server: authServer, client: site, requestURI: "urn:ietf:params:oauth:request_uri:req-1")
        #expect(url.absoluteString == "https://auth.test/oauth/authorize?client_id=https%3A%2F%2Fkennerspiel.com%2Fat%2Fios-client-metadata.json&request_uri=urn%3Aietf%3Aparams%3Aoauth%3Arequest_uri%3Areq-1")
    }

    @Test func readsTheCallback() throws {
        let good = URL(string: "com.kennerspiel:/oauth?iss=https%3A%2F%2Fauth.test&state=st&code=abc")!
        #expect(try ATOAuth.code(from: good, expectedState: "st", issuer: "https://auth.test") == "abc")
        #expect(throws: OAuthError.stateMismatch) { try ATOAuth.code(from: good, expectedState: "other", issuer: "https://auth.test") }
        #expect(throws: OAuthError.wrongServer) { try ATOAuth.code(from: good, expectedState: "st", issuer: "https://other.test") }
        let refused = URL(string: "com.kennerspiel:/oauth?error=access_denied&state=st")!
        #expect(throws: OAuthError.refused("access_denied")) { try ATOAuth.code(from: refused, expectedState: "st", issuer: "https://auth.test") }
        let empty = URL(string: "com.kennerspiel:/oauth?iss=https%3A%2F%2Fauth.test&state=st")!
        #expect(throws: OAuthError.noCode) { try ATOAuth.code(from: empty, expectedState: "st", issuer: "https://auth.test") }
    }

    @Test func makesTheTokenRequests() {
        #expect(form(ATOAuth.tokenRequest(server: authServer, client: site, code: "a/b", verifier: "v")) == [
            "grant_type": "authorization_code", "code": "a/b", "redirect_uri": "com.kennerspiel:/oauth",
            "client_id": site.clientId, "code_verifier": "v",
        ])
        #expect(form(ATOAuth.refreshRequest(tokenEndpoint: authServer.tokenEndpoint, client: site, refreshToken: "r1")) == [
            "grant_type": "refresh_token", "refresh_token": "r1", "client_id": site.clientId,
        ])
    }

    @Test func theTokensMustBeForTheAccountOfTheSignIn() throws {
        let tokens = try ATOAuth.tokens(from: (Data(tokensJSON().utf8), response()), did: alice)
        #expect(tokens.accessToken == "access-1")
        #expect(tokens.refreshToken == "refresh-1")
        #expect(tokens.expiresIn == 3600)
        #expect(throws: OAuthError.wrongAccount) { try ATOAuth.tokens(from: (Data(tokensJSON(sub: bob).utf8), response()), did: alice) }
        #expect(throws: OAuthError.noPermission) {
            try ATOAuth.tokens(from: (Data(tokensJSON(scope: "transition:generic").utf8), response()), did: alice)
        }
        let refused = (Data(#"{"error":"invalid_grant","error_description":"The code is old."}"#.utf8), response(400))
        #expect(throws: ServerError.refused("The code is old.")) { try ATOAuth.tokens(from: refused, did: alice) }
    }
}
