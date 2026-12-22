import Foundation
@testable import KennerspielKit

/// The reply of `get_game` for a game that did not start.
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
    private var _refuse: MCPError?

    init(snapshots: [GameSnapshot] = [], legal: [[String]: [String]] = [:], lobby: Lobby? = nil) {
        _snapshots = snapshots
        _legal = legal
        _lobby = lobby
    }

    var sent: [String] { lock.withLock { _sent } }
    var refuse: MCPError? {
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
            guard let first = _snapshots.first else { throw MCPError.tool("no snapshot") }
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

    func createGame(color: Seat, setup: LobbySetup) async throws -> Lobby {
        try record("create \(color.rawValue) \(setup.country) \(setup.length) \(setup.variant ?? "-")")
        return FakeService.lobby(mine: [color], others: [])
    }

    func join(_: String, color: Seat) async throws {
        try record("join \(color.rawValue)")
        lock.withLock {
            _lobby = _lobby.map { FakeService.lobby(mine: $0.myColors + [color], others: $0.seats.filter { !$0.isMe }.map(\.color), setup: $0.setup) }
        }
    }

    func leave(_: String, color: Seat?) async throws -> Lobby {
        try record("leave \(color?.rawValue ?? "all")")
        return lock.withLock {
            let old = _lobby ?? FakeService.lobby(mine: [], others: [])
            let next = FakeService.lobby(
                mine: old.myColors.filter { color != nil && $0 != color }, others: old.seats.filter { !$0.isMe }.map(\.color), setup: old.setup
            )
            _lobby = next
            return next
        }
    }

    func configure(_: String, setup: LobbySetup) async throws -> Lobby {
        try record("configure \(setup.length) \(setup.variant ?? "-")")
        return lock.withLock {
            let old = _lobby ?? FakeService.lobby(mine: [], others: [])
            let next = FakeService.lobby(mine: old.myColors, others: old.seats.filter { !$0.isMe }.map(\.color), setup: setup)
            _lobby = next
            return next
        }
    }

    /// After the start, `game` gives the snapshots and not the lobby.
    func start(_: String) async throws {
        try record("start")
        lock.withLock { _lobby = nil }
    }

    static func lobby(mine: [Seat], others: [Seat], setup: LobbySetup = LobbySetup()) -> Lobby {
        let seats = mine.map { LobbySeat(color: $0, isMe: true) } + others.map { LobbySeat(color: $0, isMe: false) }
        return Lobby(
            instanceId: "i1", isOwner: true,
            config: GameConfig(players: max(seats.count, 1), length: setup.length, country: setup.country, variant: setup.variant),
            seats: seats, myColors: mine,
            freeColors: Seat.allCases.filter { seat in !seats.contains { $0.color == seat } },
            canStart: !seats.isEmpty
        )
    }
}
