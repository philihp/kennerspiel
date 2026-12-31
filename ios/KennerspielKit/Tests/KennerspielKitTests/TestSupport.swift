import Foundation
@testable import KennerspielKit

/// A saved game that did not start: the lobby fields, with no state.
let lobbyFixture = #"""
{"instance_id":"i1","status":"SETUP","is_owner":true,"config":{"players":2,"country":"france","length":"long"},"seats":[{"color":"red","is_me":true},{"color":"green","is_me":false}],"my_colors":["red"],"free_colors":["blue","white"],"can_start":true,"commands":["CONFIG 2 france long"],"note":"n"}
"""#

func decodeSnapshot(_ json: String) -> GameSnapshot {
    try! JSONDecoder().decode(GameSnapshot.self, from: Data(json.utf8))
}

/// The fixture, but it is the turn of red (this player).
let myTurnFixture = getGameFullFixture.replacingOccurrences(
    of: #""currentPlayerIndex":1,"activePlayerIndex":1"#, with: #""currentPlayerIndex":0,"activePlayerIndex":0"#
)

/// The files of the app that the tests read: the tiles and the demo town.
enum AppFiles {
    static let ios = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    static let tiles = ios.appendingPathComponent("App/Resources/Tiles")
    static let showcase = ios.appendingPathComponent("App/Resources/Demo/showcase.json")

    static let tileset = try! JSONDecoder().decode(Tileset.self, from: Data(contentsOf: tiles.appendingPathComponent("tileset.json")))
}

/// A service that answers from values that the test sets, and keeps what the store asked for.
final class FakeService: GameServing, @unchecked Sendable {
    private let lock = NSLock()
    private var _snapshots: [GameSnapshot]
    private var _legal: [[String]: [String]]
    private var _sent: [String] = []
    private var _lobby: Lobby?
    private var _refuse: ServerError?

    init(snapshots: [GameSnapshot] = [], legal: [[String]: [String]] = [:], lobby: Lobby? = nil) {
        _snapshots = snapshots
        _legal = legal
        _lobby = lobby
    }

    var sent: [String] { lock.withLock { _sent } }
    var refuse: ServerError? {
        get { lock.withLock { _refuse } }
        set { lock.withLock { _refuse = newValue } }
    }

    var lobby: Lobby? {
        get { lock.withLock { _lobby } }
        set { lock.withLock { _lobby = newValue } }
    }

    private func record(_ text: String) throws {
        try lock.withLock {
            _sent.append(text)
            if let refuse = _refuse { throw refuse }
        }
    }

    func listMyGames(onlyMyTurn _: Bool) async throws -> [GameListing] {
        try record("list")
        return [GameListing(instanceId: "g1", myColors: [.red], status: "PLAYING", activeColor: .red, myTurn: true, moveCount: 4)]
    }

    /// Gives the first snapshot. Each move or undo drops it, while one more is there.
    func game(_ instanceId: String) async throws -> GameSnapshot {
        try lock.withLock {
            if let refuse = _refuse { throw refuse }
            if let lobby = _lobby {
                return GameSnapshot(instanceId: instanceId, myColors: lobby.myColors, state: nil, status: "SETUP", lobby: lobby)
            }
            guard let first = _snapshots.first else { throw ServerError.refused("no snapshot") }
            return first
        }
    }

    func legalMoves(_: String, partial: [String]) async throws -> LegalMoves {
        let completions = lock.withLock { _legal[partial] ?? [] }
        return LegalMoves(myTurn: true, partial: partial, partialIsCompleteCommand: completions.contains(""), completions: completions)
    }

    func makeMove(_: String, command: String) async throws {
        try record(command)
        lock.withLock { if _snapshots.count > 1 { _snapshots.removeFirst() } }
    }

    func undo(_: String) async throws {
        try record("undo")
    }

    func nextEvents(_: String, timeoutSeconds _: Int) async throws -> GameEvents {
        GameEvents(events: [], timedOut: true)
    }

    func createGame(color: Seat, players: Int, setup: LobbySetup) async throws -> Lobby {
        try record("create \(color.rawValue) \(players) \(setup.country) \(setup.length) \(setup.variant ?? "-")")
        return FakeService.lobby(mine: [color], others: [], players: players, setup: setup)
    }

    func join(_: String, color: Seat) async throws {
        try record("join \(color.rawValue)")
        lock.withLock {
            _lobby = _lobby.map {
                FakeService.lobby(
                    mine: $0.myColors + [color], others: $0.seats.filter { !$0.isMe }.map(\.color),
                    players: $0.config?.players ?? 4, setup: $0.setup
                )
            }
        }
    }

    /// After the start, `game` gives the snapshots and not the lobby.
    func start(_: String) async throws {
        try record("start")
        lock.withLock { _lobby = nil }
    }

    /// A lobby as the service gives it: no seat is free when all the seats of the game are taken.
    static func lobby(mine: [Seat], others: [Seat], players: Int = 3, setup: LobbySetup = LobbySetup()) -> Lobby {
        let seats = mine.map { LobbySeat(color: $0, isMe: true) } + others.map { LobbySeat(color: $0, isMe: false) }
        let full = seats.count >= players
        return Lobby(
            instanceId: "i1", isOwner: true,
            config: GameConfig(players: players, length: setup.length, country: setup.country, variant: setup.variant),
            seats: seats, myColors: mine,
            freeColors: full ? [] : Seat.allCases.filter { seat in !seats.contains { $0.color == seat } },
            canStart: full && !mine.isEmpty
        )
    }
}

/// One reply of a server in a test.
struct Scripted {
    let status: Int
    let body: String
    let headers: [String: String]

    static func ok(_ body: String, headers: [String: String] = [:]) -> Scripted {
        Scripted(status: 200, body: body, headers: headers)
    }

    static func failure(_ status: Int, _ body: String = "", headers: [String: String] = [:]) -> Scripted {
        Scripted(status: status, body: body, headers: headers)
    }
}

/// A transport that answers from a list, and keeps the requests. A request with no reply in the list fails.
final class ScriptedTransport: HTTPTransport, @unchecked Sendable {
    private let lock = NSLock()
    private var replies: [Scripted]
    private var _sent: [URLRequest] = []

    init(_ replies: [Scripted]) {
        self.replies = replies
    }

    var sent: [URLRequest] { lock.withLock { _sent } }
    /// The addresses of the requests, in the sequence in which they came.
    var urls: [String] { sent.map { $0.url?.absoluteString ?? "" } }
    /// The JSON bodies of the requests that have one.
    var bodies: [JSONValue] { sent.compactMap { $0.httpBody.flatMap { try? JSONDecoder().decode(JSONValue.self, from: $0) } } }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let reply = lock.withLock { () -> Scripted? in
            _sent.append(request)
            return replies.isEmpty ? nil : replies.removeFirst()
        }
        guard let reply, let url = request.url,
              let response = HTTPURLResponse(url: url, statusCode: reply.status, httpVersion: "HTTP/1.1", headerFields: reply.headers)
        else { throw ServerError.malformed("the test has no reply for \(request.url?.absoluteString ?? "a request")") }
        return (Data(reply.body.utf8), response)
    }
}

/// A value that a `@Sendable` closure of a test can write.
final class Box<Value>: @unchecked Sendable {
    private let lock = NSLock()
    private var _value: Value

    init(_ value: Value) {
        _value = value
    }

    var value: Value {
        get { lock.withLock { _value } }
        set { lock.withLock { _value = newValue } }
    }
}

/// The parts of a signed text (JWT), decoded. The tests read the proofs of the requests with it.
func jwtParts(_ token: String) -> [JSONValue] {
    token.split(separator: ".").prefix(2).compactMap { part in
        base64URLData(String(part)).flatMap { try? JSONDecoder().decode(JSONValue.self, from: $0) }
    }
}

func base64URLData(_ text: String) -> Data? {
    let plain = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    return Data(base64Encoded: plain + String(repeating: "=", count: (4 - plain.count % 4) % 4))
}

extension JSONValue {
    /// A field of an object, or null.
    subscript(key: String) -> JSONValue {
        if case let .object(fields) = self { return fields[key] ?? .null }
        return .null
    }
}

/// 2026-12-30 12:00:00 UTC.
let noon = Date(timeIntervalSince1970: 1_798_632_000)
let site = ATClient(site: URL(string: "https://kennerspiel.com")!)
