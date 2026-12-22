import Foundation

/// What the app asks of the server. Each move goes to the server as one text command, for example "USE LR2" or
/// "BUILD G07 3 1". The server holds the game engine and the database; the app holds no rules and no database key.
public protocol GameServing: Sendable {
    func listMyGames(onlyMyTurn: Bool) async throws -> [GameListing]
    func game(_ instanceId: String) async throws -> GameSnapshot
    func legalMoves(_ instanceId: String, partial: [String]) async throws -> LegalMoves
    /// Sends one command. The server checks it, adds a timestamp if the variant needs one, and saves it.
    func makeMove(_ instanceId: String, command: String) async throws
    func undo(_ instanceId: String) async throws
    /// Waits until the game changes or the time ends (at most 55 seconds).
    func nextEvents(_ instanceId: String, timeoutSeconds: Int) async throws -> GameEvents

    /// Makes a new game on the server and takes a seat in its lobby.
    func createGame(color: Seat, setup: LobbySetup) async throws -> Lobby
    func join(_ instanceId: String, color: Seat) async throws
    /// Gives up one seat, or all seats of this player if `color` is nil.
    func leave(_ instanceId: String, color: Seat?) async throws -> Lobby
    func configure(_ instanceId: String, setup: LobbySetup) async throws -> Lobby
    func start(_ instanceId: String) async throws
}

/// The game protocol over the MCP endpoint of the Kennerspiel server.
public struct GameService: GameServing {
    let client: MCPClient

    public init(client: MCPClient) {
        self.client = client
    }

    public func listMyGames(onlyMyTurn: Bool = false) async throws -> [GameListing] {
        try await client.call("list_my_games", ["only_my_turn": .bool(onlyMyTurn)], as: [GameListing].self)
    }

    public func game(_ instanceId: String) async throws -> GameSnapshot {
        try await client.call("get_game", ["instance_id": .string(instanceId), "detail": "full"], as: GameSnapshot.self)
    }

    public func legalMoves(_ instanceId: String, partial: [String]) async throws -> LegalMoves {
        try await client.call(
            "get_legal_moves",
            ["instance_id": .string(instanceId), "partial": .strings(partial)],
            as: LegalMoves.self
        )
    }

    public func makeMove(_ instanceId: String, command: String) async throws {
        _ = try await client.callText("make_move", ["instance_id": .string(instanceId), "command": .string(command)])
    }

    public func undo(_ instanceId: String) async throws {
        _ = try await client.callText("undo_move", ["instance_id": .string(instanceId)])
    }

    public func nextEvents(_ instanceId: String, timeoutSeconds: Int = 50) async throws -> GameEvents {
        try await client.call(
            "subscribe_events",
            [
                "filter_instance_ids": .strings([instanceId]),
                "timeout_sec": .number(Double(min(max(timeoutSeconds, 1), 55))),
            ],
            as: GameEvents.self
        )
    }

    public func createGame(color: Seat, setup: LobbySetup) async throws -> Lobby {
        try await client.call(
            "create_game",
            Self.arguments(of: setup).merging(["color": .string(color.rawValue)]) { $1 },
            as: Lobby.self
        )
    }

    public func join(_ instanceId: String, color: Seat) async throws {
        _ = try await client.callText("join_game", ["instance": .string(instanceId), "color": .string(color.rawValue)])
    }

    public func leave(_ instanceId: String, color: Seat?) async throws -> Lobby {
        let seat: [String: JSONValue] = color.map { ["color": .string($0.rawValue)] } ?? [:]
        return try await client.call(
            "leave_game", seat.merging(["instance_id": .string(instanceId)]) { $1 }, as: Lobby.self
        )
    }

    public func configure(_ instanceId: String, setup: LobbySetup) async throws -> Lobby {
        try await client.call(
            "configure_game",
            Self.arguments(of: setup, clearsVariant: true).merging(["instance_id": .string(instanceId)]) { $1 },
            as: Lobby.self
        )
    }

    public func start(_ instanceId: String) async throws {
        _ = try await client.callText("start_game", ["instance_id": .string(instanceId)])
    }

    /// The tool arguments of a mode. `configure_game` takes `variant: null` to remove the variant.
    static func arguments(of setup: LobbySetup, clearsVariant: Bool = false) -> [String: JSONValue] {
        let variant: [String: JSONValue] = setup.variant.map { ["variant": .string($0)] }
            ?? (clearsVariant ? ["variant": .null] : [:])
        return variant.merging(["country": .string(setup.country), "length": .string(setup.length)]) { $1 }
    }
}
