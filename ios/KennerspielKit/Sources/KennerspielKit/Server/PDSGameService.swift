import Foundation

/// The games of an atproto account. A game is a thread of records in the data stores (PDS) of its players:
/// the first record has the CONFIG command, and each reply has one command and names the record before it.
///
/// - The app writes its records directly to the PDS of the player.
/// - The app reads the state of a game from the website, which replays the public records with the game engine.
///   The website keeps nothing.
///
/// A game can have more than one line, because two records can reply to the same record. The app shows the
/// main line of the game, which is the same for all the players.
public actor PDSGameService: GameServing {
    public static let gameCollection = "com.kennerspiel.game"
    public static let moveCollection = "com.kennerspiel.move"

    let client: ATClient
    let session: ATSession
    let transport: HTTPTransport
    let now: @Sendable () -> Date
    /// The time between two reads of a game while the app waits for the other players.
    let pollSeconds: Double

    /// For each game, the newest record that the app knows. The website finds the players of the game on the
    /// line to this record.
    var known: [String: String] = [:]
    /// For each game where the player took a record back: the record that the game stays at until the next move.
    var pinned: [String: String] = [:]
    /// The last view of each game.
    var views: [String: ThreadView] = [:]

    public init(
        client: ATClient,
        session: ATSession,
        transport: HTTPTransport = URLSessionTransport(),
        pollSeconds: Double = 4,
        now: @escaping @Sendable () -> Date = { Date() }
    ) {
        self.client = client
        self.session = session
        self.transport = transport
        self.pollSeconds = pollSeconds
        self.now = now
    }

    nonisolated var did: String { session.did }

    // MARK: reads, from the website

    /// The reply of `GET /api/at/games`: for each game, what the hall shows and the last record of its main line.
    struct Games: Decodable {
        struct Entry: Decodable {
            let listing: GameListing
            let tip: String?

            enum CodingKeys: String, CodingKey { case tip }

            init(from decoder: Decoder) throws {
                listing = try GameListing(from: decoder)
                tip = try decoder.container(keyedBy: CodingKeys.self).decodeIfPresent(String.self, forKey: .tip)
            }
        }

        let games: [Entry]
    }

    public func listMyGames(onlyMyTurn: Bool) async throws -> [GameListing] {
        let reply = try await transport.send(Wire.get(Wire.url(client.site, path: "/api/at/games", query: [("did", did)])))
        let games = try Wire.decode(Games.self, reply, what: "the games").games
        known = games.reduce(into: known) { known, entry in
            known[entry.listing.instanceId] = entry.tip ?? known[entry.listing.instanceId]
        }
        return games.map(\.listing).filter { !onlyMyTurn || $0.myTurn }
    }

    /// Reads the game from the website: the main line, or the record that the player went back to.
    func read(_ instanceId: String) async throws -> ThreadView {
        let query: [(String, String)] = pinned[instanceId].map { [("uri", $0)] }
            ?? [("uri", known[instanceId] ?? instanceId), ("follow", "game")]
        let reply = try await transport.send(Wire.get(Wire.url(client.site, path: "/api/at/thread", query: query)))
        let view = try Wire.decode(ThreadView.self, reply, what: "the game")
        if pinned[instanceId] == nil { known[instanceId] = view.tip.uri }
        views[instanceId] = view
        return view
    }

    func current(_ instanceId: String) async throws -> ThreadView {
        if let view = views[instanceId] { return view }
        return try await read(instanceId)
    }

    public func game(_ instanceId: String) async throws -> GameSnapshot {
        try await read(instanceId).snapshot(for: did)
    }

    /// The website replays the commands of the last view. This request reads nothing from the network,
    /// thus it is quick enough to ask for each word of a command.
    public func legalMoves(_ instanceId: String, partial: [String]) async throws -> LegalMoves {
        let view = try await current(instanceId)
        guard view.canMove(did) else {
            return LegalMoves(myTurn: false, partial: partial, partialIsCompleteCommand: false, completions: [])
        }
        let words: [String: JSONValue] = ["commands": .strings(view.commands), "partial": .strings(partial)]
        let body: JSONValue = .object(words.merging(view.rules.map { ["rules": .string($0)] } ?? [:]) { $1 })
        let reply = try await transport.send(try Wire.json(Wire.url(client.site, path: "/api/at/completions"), body))
        let legal = try Wire.decode(LegalMoves.self, reply, what: "the legal moves")
        return LegalMoves(
            myTurn: true, partial: partial, partialIsCompleteCommand: legal.partialIsCompleteCommand,
            completions: legal.completions
        )
    }

    public func nextEvents(_ instanceId: String, timeoutSeconds: Int) async throws -> GameEvents {
        try await wait(instanceId, rounds: max(1, Int(Double(timeoutSeconds) / max(pollSeconds, 0.001))))
    }

    /// Reads the game again after a pause, until its last record is a different one.
    func wait(_ instanceId: String, rounds: Int) async throws -> GameEvents {
        guard rounds > 0, !Task.isCancelled else { return GameEvents(events: [], timedOut: true) }
        try await Task.sleep(for: .seconds(pollSeconds))
        let before = views[instanceId]?.tip.uri
        let view = try await read(instanceId)
        guard let before, before != view.tip.uri else { return try await wait(instanceId, rounds: rounds - 1) }
        let event = GameEvent(instanceId: instanceId, moveCount: view.commands.count, latestCommand: view.commands.last)
        return GameEvents(events: [event], timedOut: false)
    }

    // MARK: writes, to the PDS of the player

    static func iso(_ date: Date, fraction: Bool) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = fraction ? [.withInternetDateTime, .withFractionalSeconds] : [.withInternetDateTime]
        return formatter.string(from: date)
    }

    static func reference(_ ref: RecordRef) -> JSONValue {
        ["uri": .string(ref.uri), "cid": .string(ref.cid)]
    }

    /// The body of `com.atproto.repo.createRecord` for a game record (no reply) or a move record.
    /// `rules` is only on a game record: the version of the game engine, as the website gives it.
    static func record(
        repo: String, collection: String, command: String, createdAt: String, reply: (root: RecordRef, parent: RecordRef)?,
        rules: String? = nil
    ) -> JSONValue {
        let links: [String: JSONValue] = reply.map {
            ["reply": .object(["root": reference($0.root), "parent": reference($0.parent)])]
        } ?? [:]
        let version: [String: JSONValue] = rules.map { ["rules": .string($0)] } ?? [:]
        let fields: [String: JSONValue] = ["$type": .string(collection), "command": .string(command), "createdAt": .string(createdAt)]
        let record = fields.merging(links) { $1 }.merging(version) { $1 }
        return ["repo": .string(repo), "collection": .string(collection), "record": .object(record)]
    }

    func write(
        collection: String, command: String, reply: (root: RecordRef, parent: RecordRef)?, rules: String? = nil
    ) async throws -> RecordRef {
        let body = Self.record(
            repo: did, collection: collection, command: command, createdAt: Self.iso(now(), fraction: true), reply: reply,
            rules: rules
        )
        let url = Wire.url(session.identity.pds, path: "/xrpc/com.atproto.repo.createRecord")
        return try Wire.decode(RecordRef.self, try await session.send(try Wire.json(url, body)), what: "the new record")
    }

    /// A reply to the last record of the game. After it, this record is the newest record that the app knows.
    func reply(_ instanceId: String, to view: ThreadView, command: String) async throws {
        let made = try await write(collection: Self.moveCollection, command: command, reply: (root: view.root, parent: view.tip))
        pinned[instanceId] = nil
        known[instanceId] = made.uri
        views[instanceId] = nil
    }

    public func makeMove(_ instanceId: String, command: String) async throws {
        let view = try await current(instanceId)
        let stamped = view.usesTimestamps && !command.contains("#") ? "\(command) #\(Self.iso(now(), fraction: false))" : command
        try await reply(instanceId, to: view, command: stamped)
    }

    /// The game goes back to the record before the last record of this player. The app writes nothing: the next
    /// move of the player is a second reply to that record, and it takes the place of the first.
    /// The website does not let it take the place of a record that a different player answered.
    public func undo(_ instanceId: String) async throws {
        let view = try await current(instanceId)
        guard !view.isLobby, let parent = view.parent, RecordRef.author(of: view.tip.uri) == did else {
            throw ServerError.refused("You can take back only your own last move.")
        }
        pinned[instanceId] = parent.uri
        views[instanceId] = nil
    }

    struct Rules: Decodable {
        let rules: String
    }

    /// The version of the game engine that the website plays. A new game record names it, thus a later change of the
    /// rules does not change the game.
    func currentRules() async throws -> String {
        let reply = try await transport.send(Wire.get(Wire.url(client.site, path: "/api/at/rules")))
        return try Wire.decode(Rules.self, reply, what: "the rules").rules
    }

    public func createGame(color: Seat, players: Int, setup: LobbySetup) async throws -> Lobby {
        let config = (["CONFIG", String(players), setup.country, setup.length] + (setup.variant.map { [$0] } ?? []))
            .joined(separator: " ")
        let rules = try await currentRules()
        let root = try await write(collection: Self.gameCollection, command: config, reply: nil, rules: rules)
        let seat = try await write(collection: Self.moveCollection, command: "SEAT \(color.engine)", reply: (root: root, parent: root))
        known[root.uri] = seat.uri
        return try await read(root.uri).lobby(for: did)
    }

    public func join(_ instanceId: String, color: Seat) async throws {
        let view = try await read(instanceId)
        guard view.isLobby else { throw ServerError.refused("The game started.") }
        try await reply(instanceId, to: view, command: "SEAT \(color.engine)")
    }

    public func start(_ instanceId: String) async throws {
        let view = try await read(instanceId)
        guard let command = view.lobby?.startCommand, view.lobby?.canStart.contains(did) == true else {
            throw ServerError.refused("A player with a seat can start the game when all the seats are taken.")
        }
        try await reply(instanceId, to: view, command: command)
    }
}
