import Foundation

/// The sign-in of an atproto account, in two parts. Between the parts, the app shows the sign-in page of the
/// server of the account. The app never sees the password.
public struct ATSignIn: Sendable {
    public let client: ATClient
    let plc: URL
    let transport: HTTPTransport
    let now: @Sendable () -> Date

    public init(
        client: ATClient,
        plc: URL = ATIdentityWire.plcDirectory,
        transport: HTTPTransport = URLSessionTransport(),
        now: @escaping @Sendable () -> Date = { Date() }
    ) {
        self.client = client
        self.plc = plc
        self.transport = transport
        self.now = now
    }

    /// A sign-in that waits for the player to finish on the sign-in page.
    public struct Pending: Sendable {
        public let identity: ATIdentity
        public let server: AuthServer
        /// The sign-in page.
        public let url: URL
        let verifier: String
        let state: String
        let sender: ProofSender
    }

    /// Finds an account from a handle ("alice.example.com") or a DID.
    public func identity(of account: String) async throws -> ATIdentity {
        let name = ATIdentityWire.normalize(account)
        guard !name.isEmpty else { throw ServerError.refused("Write the handle of your account, for example alice.bsky.social.") }
        let did: String
        if ATIdentityWire.isDID(name) {
            did = name
        } else {
            did = try await self.did(ofHandle: name)
        }
        guard let url = ATIdentityWire.documentURL(did: did, plc: plc) else {
            throw ServerError.refused("\(did) is not an atproto account.")
        }
        let (data, response) = try await transport.send(Wire.get(url))
        guard response.statusCode == 200 else { throw ServerError.refused("The account \(name) was not found.") }
        let found = try ATIdentityWire.identity(did: did, document: data)
        // A handle is correct only if the handle gives the DID and the DID gives the handle.
        return ATIdentity(did: did, pds: found.pds, handle: found.handle == name ? name : nil)
    }

    func did(ofHandle handle: String) async throws -> String {
        let reply = try await transport.send(Wire.get(ATIdentityWire.resolveHandleURL(site: client.site, handle: handle)))
        guard reply.1.statusCode == 200 else { throw ServerError.refused("The account \(handle) was not found.") }
        return try Wire.decode(ATIdentityWire.Resolved.self, reply, what: "the handle").did
    }

    /// The server that signs the accounts of a PDS in.
    func server(of pds: URL) async throws -> AuthServer {
        let (resource, _) = try await transport.send(Wire.get(ATOAuth.resourceURL(pds: pds)))
        let issuer = try ATOAuth.issuer(fromResource: resource)
        guard let url = ATOAuth.serverURL(issuer: issuer) else { throw OAuthError.wrongServer }
        let (description, _) = try await transport.send(Wire.get(url))
        return try ATOAuth.server(from: description, issuer: issuer)
    }

    /// Part 1: finds the account and its server, and sends the parameters of the sign-in to the server.
    public func begin(
        account: String,
        key: DPoPKey = DPoPKey(),
        verifier: String = PKCE.verifier(randomBytes: PKCE.randomBytes()),
        state: String = PKCE.verifier(randomBytes: PKCE.randomBytes(count: 16))
    ) async throws -> Pending {
        let identity = try await self.identity(of: account)
        let server = try await self.server(of: identity.pds)
        let sender = ProofSender(key: key, transport: transport, now: now)
        let push = ATOAuth.pushRequest(
            server: server, client: client, challenge: PKCE.challenge(for: verifier), state: state, account: identity.did
        )
        let requestURI = try ATOAuth.requestURI(from: try await sender.send(push))
        return Pending(
            identity: identity, server: server,
            url: ATOAuth.authorizeURL(server: server, client: client, requestURI: requestURI),
            verifier: verifier, state: state, sender: sender
        )
    }

    /// Part 2: reads the redirect of the sign-in page, and gets the tokens.
    public func finish(_ pending: Pending, callback: URL) async throws -> (state: ATSessionState, sender: ProofSender) {
        let code = try ATOAuth.code(from: callback, expectedState: pending.state, issuer: pending.server.issuer)
        let request = ATOAuth.tokenRequest(server: pending.server, client: client, code: code, verifier: pending.verifier)
        let tokens = try ATOAuth.tokens(from: try await pending.sender.send(request), did: pending.identity.did)
        let state = ATSessionState(
            identity: pending.identity, tokenEndpoint: pending.server.tokenEndpoint, key: pending.sender.key,
            accessToken: tokens.accessToken, refreshToken: tokens.refreshToken,
            expiresAt: tokens.expiresIn.map { now().timeIntervalSince1970 + Double($0) }
        )
        return (state, pending.sender)
    }
}
