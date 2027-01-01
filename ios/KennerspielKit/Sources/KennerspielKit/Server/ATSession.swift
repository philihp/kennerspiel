import Foundation

/// What the app keeps of a sign-in. It goes into the Keychain.
public struct ATSessionState: Codable, Equatable, Sendable {
    public let identity: ATIdentity
    public let tokenEndpoint: URL
    public let key: DPoPKey
    public var accessToken: String
    public var refreshToken: String?
    /// When the access token ends, in seconds since 1970.
    public var expiresAt: Double?

    public init(
        identity: ATIdentity, tokenEndpoint: URL, key: DPoPKey, accessToken: String, refreshToken: String?,
        expiresAt: Double?
    ) {
        self.identity = identity
        self.tokenEndpoint = tokenEndpoint
        self.key = key
        self.accessToken = accessToken
        self.refreshToken = refreshToken
        self.expiresAt = expiresAt
    }

    func with(_ tokens: TokenReply, at time: Date) -> ATSessionState {
        ATSessionState(
            identity: identity, tokenEndpoint: tokenEndpoint, key: key, accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken ?? refreshToken,
            expiresAt: tokens.expiresIn.map { time.timeIntervalSince1970 + Double($0) }
        )
    }
}

/// The session of an account on its PDS. It sends requests with the token and a proof, and gets a new token
/// when the old one ends. The server gives a new refresh token each time, and the old one stops: thus only one
/// refresh runs at a time.
public actor ATSession {
    public private(set) var state: ATSessionState
    let client: ATClient
    let sender: ProofSender
    let now: @Sendable () -> Date
    /// Called with the new state after each refresh, and with nil when the session ended.
    let onChange: @Sendable (ATSessionState?) -> Void
    var refreshing: Task<Void, Error>?

    /// The app gets a new token this number of seconds before the old one ends.
    static let margin: Double = 30

    public init(
        state: ATSessionState,
        client: ATClient,
        sender: ProofSender,
        now: @escaping @Sendable () -> Date = { Date() },
        onChange: @escaping @Sendable (ATSessionState?) -> Void = { _ in }
    ) {
        self.state = state
        identity = state.identity
        self.client = client
        self.sender = sender
        self.now = now
        self.onChange = onChange
    }

    /// The account of the session. It does not change.
    public nonisolated let identity: ATIdentity
    public nonisolated var did: String { identity.did }

    /// Sends a request to the PDS of the account.
    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        if let end = state.expiresAt, end - Self.margin < now().timeIntervalSince1970 { try await refresh() }
        let first = try await sender.send(request, accessToken: state.accessToken)
        guard first.1.statusCode == 401 else { return first }
        try await refresh()
        let second = try await sender.send(request, accessToken: state.accessToken)
        if second.1.statusCode == 401 { throw ended() }
        return second
    }

    func refresh() async throws {
        if let running = refreshing { return try await running.value }
        let task = Task { try await self.renew() }
        refreshing = task
        defer { refreshing = nil }
        try await task.value
    }

    func renew() async throws {
        guard let refreshToken = state.refreshToken else { throw ended() }
        let request = ATOAuth.refreshRequest(tokenEndpoint: state.tokenEndpoint, client: client, refreshToken: refreshToken)
        let reply = try await sender.send(request)
        // 400 and 401: the server does not accept the refresh token. Other failures can go away, thus the session stays.
        if reply.1.statusCode == 400 || reply.1.statusCode == 401 { throw ended() }
        state = state.with(try ATOAuth.tokens(from: reply, did: state.identity.did), at: now())
        onChange(state)
    }

    func ended() -> ServerError {
        onChange(nil)
        return .unauthorized
    }
}
