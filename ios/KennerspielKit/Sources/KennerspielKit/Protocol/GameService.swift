import Foundation

/// The game protocol. Each move goes to the server as one text command, for example "USE LR2" or "BUILD G07 3 1".
public struct GameService: Sendable {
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

    /// Sends one command. The server checks it, adds a timestamp if the variant needs one, and saves it.
    public func makeMove(_ instanceId: String, command: String) async throws {
        _ = try await client.callText("make_move", ["instance_id": .string(instanceId), "command": .string(command)])
    }

    public func undo(_ instanceId: String) async throws {
        _ = try await client.callText("undo_move", ["instance_id": .string(instanceId)])
    }

    /// Waits until the game changes or the time ends (at most 55 seconds).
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
}
