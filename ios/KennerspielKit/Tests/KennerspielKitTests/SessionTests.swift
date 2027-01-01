import Foundation
import Testing
@testable import KennerspielKit

let pdsURL = URL(string: "https://pds.test")!

func sessionState(expiresAt: Double? = nil, refreshToken: String? = "refresh-1") -> ATSessionState {
    ATSessionState(
        identity: ATIdentity(did: alice, pds: pdsURL, handle: "alice.test"), tokenEndpoint: authServer.tokenEndpoint,
        key: DPoPKey(), accessToken: "access-1", refreshToken: refreshToken, expiresAt: expiresAt
    )
}

func authorization(_ request: URLRequest) -> String? { request.value(forHTTPHeaderField: "Authorization") }

@Suite("atproto sign-in: the two parts")
struct ATSignInTests {
    /// The replies of a sign-in with a handle, up to the sign-in page.
    let beginning: [Scripted] = [
        .ok(#"{"did":"did:plc:alice"}"#),
        .ok(aliceDocument),
        .ok(#"{"resource":"https://pds.test","authorization_servers":["https://auth.test"]}"#),
        .ok(authServerJSON),
        .failure(400, #"{"error":"use_dpop_nonce"}"#, headers: ["DPoP-Nonce": "n1"]),
        Scripted(status: 201, body: #"{"request_uri":"urn:ietf:params:oauth:request_uri:req-1","expires_in":300}"#, headers: [:]),
    ]

    func signIn(_ transport: ScriptedTransport) -> ATSignIn {
        ATSignIn(client: site, transport: transport, now: { noon })
    }

    @Test func findsTheAccountAndOpensTheSignInPageOfItsServer() async throws {
        let transport = ScriptedTransport(beginning)
        let pending = try await signIn(transport).begin(account: "@Alice.test", verifier: "verifier-1", state: "state-1")
        #expect(transport.urls == [
            "https://kennerspiel.com/xrpc/com.atproto.identity.resolveHandle?handle=alice.test",
            "https://plc.directory/did:plc:alice",
            "https://pds.test/.well-known/oauth-protected-resource",
            "https://auth.test/.well-known/oauth-authorization-server",
            "https://auth.test/oauth/par",
            "https://auth.test/oauth/par",
        ])
        #expect(pending.identity == ATIdentity(did: alice, pds: pdsURL, handle: "alice.test"))
        #expect(pending.url.absoluteString == "https://auth.test/oauth/authorize?client_id=https%3A%2F%2Fkennerspiel.com%2Fat%2Fios-client-metadata.json&request_uri=urn%3Aietf%3Aparams%3Aoauth%3Arequest_uri%3Areq-1")
        let pushed = form(transport.sent[5])
        #expect(pushed["login_hint"] == alice)
        #expect(pushed["state"] == "state-1")
        #expect(pushed["code_challenge"] == PKCE.challenge(for: "verifier-1"))
        #expect(jwtParts(transport.sent[5].value(forHTTPHeaderField: "DPoP") ?? "")[safe: 1]?["nonce"] == "n1")
    }

    @Test func getsTheTokensAfterTheSignInPage() async throws {
        let transport = ScriptedTransport(beginning + [.ok(tokensJSON())])
        let flow = signIn(transport)
        let pending = try await flow.begin(account: "alice.test", verifier: "verifier-1", state: "state-1")
        let callback = URL(string: "com.kennerspiel:/oauth?iss=https%3A%2F%2Fauth.test&state=state-1&code=code-1")!
        let (state, sender) = try await flow.finish(pending, callback: callback)
        #expect(transport.urls.last == "https://auth.test/oauth/token")
        #expect(form(transport.sent[6]) == [
            "grant_type": "authorization_code", "code": "code-1", "redirect_uri": "com.kennerspiel:/oauth",
            "client_id": site.clientId, "code_verifier": "verifier-1",
        ])
        #expect(state.identity.did == alice)
        #expect(state.accessToken == "access-1")
        #expect(state.refreshToken == "refresh-1")
        #expect(state.tokenEndpoint == authServer.tokenEndpoint)
        #expect(state.expiresAt == noon.timeIntervalSince1970 + 3600)
        // The tokens are of use only with the key of this sign-in.
        #expect(state.key == sender.key)
    }

    @Test func aSignInWithADIDAsksNoHandle() async throws {
        let transport = ScriptedTransport(Array(beginning.dropFirst()))
        let pending = try await signIn(transport).begin(account: alice)
        #expect(transport.urls.first == "https://plc.directory/did:plc:alice")
        // The handle of the document is not checked from its side, thus the app does not show it.
        #expect(pending.identity.handle == nil)
    }

    @Test func refusesTheTokensOfADifferentAccount() async throws {
        let transport = ScriptedTransport(beginning + [.ok(tokensJSON(sub: bob))])
        let flow = signIn(transport)
        let pending = try await flow.begin(account: "alice.test", verifier: "verifier-1", state: "state-1")
        let callback = URL(string: "com.kennerspiel:/oauth?iss=https%3A%2F%2Fauth.test&state=state-1&code=code-1")!
        await #expect(throws: OAuthError.wrongAccount) { _ = try await flow.finish(pending, callback: callback) }
    }

    @Test func refusesACallbackOfADifferentSignIn() async throws {
        let transport = ScriptedTransport(beginning)
        let flow = signIn(transport)
        let pending = try await flow.begin(account: "alice.test", verifier: "verifier-1", state: "state-1")
        let callback = URL(string: "com.kennerspiel:/oauth?iss=https%3A%2F%2Fauth.test&state=other&code=code-1")!
        await #expect(throws: OAuthError.stateMismatch) { _ = try await flow.finish(pending, callback: callback) }
        #expect(transport.sent.count == 6)
    }

    @Test func tellsWhenTheAccountIsNotFound() async {
        let transport = ScriptedTransport([.failure(400, #"{"error":"InvalidRequest","message":"Unable to resolve handle"}"#)])
        await #expect(throws: ServerError.refused("The account nobody.test was not found.")) {
            _ = try await signIn(transport).begin(account: "nobody.test")
        }
        await #expect(throws: ServerError.self) { _ = try await signIn(ScriptedTransport([])).begin(account: "  ") }
    }
}

@Suite("atproto session: the token and its renewal")
struct ATSessionTests {
    let request = Wire.get(URL(string: "https://pds.test/xrpc/com.atproto.repo.describeRepo")!)

    func session(_ state: ATSessionState, _ transport: ScriptedTransport, changes: Box<[ATSessionState?]>) -> ATSession {
        ATSession(
            state: state, client: site, sender: ProofSender(key: state.key, transport: transport, now: { noon }),
            now: { noon }, onChange: { changes.value = changes.value + [$0] }
        )
    }

    @Test func sendsTheTokenWithAProof() async throws {
        let transport = ScriptedTransport([.ok("{}")])
        let changes = Box<[ATSessionState?]>([])
        let reply = try await session(sessionState(), transport, changes: changes).send(request)
        #expect(reply.1.statusCode == 200)
        #expect(authorization(transport.sent[0]) == "DPoP access-1")
        let claims = jwtParts(transport.sent[0].value(forHTTPHeaderField: "DPoP") ?? "")[safe: 1]
        #expect(claims?["htu"] == "https://pds.test/xrpc/com.atproto.repo.describeRepo")
        #expect(claims?["ath"] != .null)
        #expect(changes.value.isEmpty)
    }

    @Test func getsANewTokenBeforeTheOldOneEnds() async throws {
        let transport = ScriptedTransport([.ok(tokensJSON(access: "access-2", refresh: "refresh-2")), .ok("{}")])
        let changes = Box<[ATSessionState?]>([])
        let old = sessionState(expiresAt: noon.timeIntervalSince1970 + 10)
        let live = session(old, transport, changes: changes)
        _ = try await live.send(request)
        #expect(transport.urls == ["https://auth.test/oauth/token", "https://pds.test/xrpc/com.atproto.repo.describeRepo"])
        #expect(form(transport.sent[0]) == ["grant_type": "refresh_token", "refresh_token": "refresh-1", "client_id": site.clientId])
        #expect(authorization(transport.sent[0]) == nil)
        #expect(authorization(transport.sent[1]) == "DPoP access-2")
        // The new tokens go to the Keychain, because the old refresh token stopped.
        #expect(changes.value.count == 1)
        #expect(changes.value.first??.refreshToken == "refresh-2")
        #expect(changes.value.first??.expiresAt == noon.timeIntervalSince1970 + 3600)
        #expect(await live.state.accessToken == "access-2")
    }

    @Test func doesNotRenewATokenThatIsStillGood() async throws {
        let transport = ScriptedTransport([.ok("{}")])
        let state = sessionState(expiresAt: noon.timeIntervalSince1970 + 600)
        _ = try await session(state, transport, changes: Box([])).send(request)
        #expect(transport.urls == ["https://pds.test/xrpc/com.atproto.repo.describeRepo"])
    }

    @Test func getsANewTokenWhenThePDSRefusesTheOldOne() async throws {
        let transport = ScriptedTransport([
            .failure(401, #"{"error":"InvalidToken","message":"The token is old."}"#),
            .ok(tokensJSON(access: "access-2", refresh: "refresh-2")),
            .ok("{}"),
        ])
        let reply = try await session(sessionState(), transport, changes: Box([])).send(request)
        #expect(reply.1.statusCode == 200)
        #expect(transport.sent.map(authorization) == ["DPoP access-1", nil, "DPoP access-2"])
    }

    @Test func theSessionEndsWhenTheServerRefusesTheRefreshToken() async {
        let transport = ScriptedTransport([.failure(400, #"{"error":"invalid_grant"}"#)])
        let changes = Box<[ATSessionState?]>([])
        let live = session(sessionState(expiresAt: noon.timeIntervalSince1970 - 5), transport, changes: changes)
        await #expect(throws: ServerError.unauthorized) { _ = try await live.send(request) }
        #expect(changes.value.count == 1)
        #expect(changes.value.first == .some(nil))
    }

    @Test func theSessionEndsWhenItHasNoRefreshToken() async {
        let transport = ScriptedTransport([.failure(401, "{}")])
        let live = session(sessionState(refreshToken: nil), transport, changes: Box([]))
        await #expect(throws: ServerError.unauthorized) { _ = try await live.send(request) }
    }

    @Test func theSessionStaysWhenTheServerHasATemporaryFailure() async {
        let transport = ScriptedTransport([.failure(503, "")])
        let changes = Box<[ATSessionState?]>([])
        let live = session(sessionState(expiresAt: noon.timeIntervalSince1970 - 5), transport, changes: changes)
        await #expect(throws: ServerError.http(503)) { _ = try await live.send(request) }
        #expect(changes.value.isEmpty)
    }

    @Test func aSavedSessionIsTheSameSession() throws {
        let state = sessionState(expiresAt: 12)
        #expect(try JSONDecoder().decode(ATSessionState.self, from: JSONEncoder().encode(state)) == state)
    }
}
