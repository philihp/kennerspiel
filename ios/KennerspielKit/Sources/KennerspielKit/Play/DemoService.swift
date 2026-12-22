import Foundation

/// A service with no server: one estate that does not change, and lobbies in memory.
/// The app uses it for the town behind the title, and when it starts with the `-demo` argument.
public actor DemoService: GameServing {
    let snapshot: GameSnapshot
    var lobbies: [String: Lobby]
    var made = 1

    /// The id of the demo town, and of the lobby that the demo has from the start.
    public static let townId = "demo-town"
    public static let firstLobbyId = "demo-lobby-1"

    public init(snapshot: GameSnapshot) {
        self.snapshot = GameSnapshot(
            instanceId: Self.townId, myColors: snapshot.myColors, state: snapshot.state, status: snapshot.status
        )
        lobbies = [Self.firstLobbyId: Self.lobby(id: Self.firstLobbyId, seats: [.red, .blue], setup: LobbySetup())]
    }

    /// Reads a reply of `get_game` with detail "full".
    public init(json: Data) throws {
        self.init(snapshot: try JSONDecoder().decode(GameSnapshot.self, from: json))
    }

    public func listMyGames(onlyMyTurn: Bool) async throws -> [GameListing] {
        let town = GameListing(
            instanceId: snapshot.instanceId, myColors: snapshot.myColors, status: snapshot.status ?? "PLAYING",
            activeColor: snapshot.state?.activeSeat, myTurn: snapshot.myTurn
        )
        let waiting = lobbies.values
            .sorted { $0.instanceId < $1.instanceId }
            .map { GameListing(instanceId: $0.instanceId, myColors: $0.myColors, status: "SETUP") }
        return ([town] + waiting).filter { !onlyMyTurn || $0.myTurn }
    }

    public func game(_ instanceId: String) async throws -> GameSnapshot {
        lobbies[instanceId].map {
            GameSnapshot(instanceId: instanceId, myColors: $0.myColors, state: nil, status: "SETUP", lobby: $0)
        } ?? snapshot
    }

    public func legalMoves(_: String, partial: [String]) async throws -> LegalMoves {
        LegalMoves(myTurn: false, partial: partial, partialIsCompleteCommand: false, completions: [])
    }

    public func makeMove(_: String, command _: String) async throws {
        throw MCPError.tool("The demo town does not take moves.")
    }

    public func undo(_: String) async throws {
        throw MCPError.tool("The demo town does not take moves.")
    }

    public func nextEvents(_: String, timeoutSeconds: Int) async throws -> GameEvents {
        try await Task.sleep(for: .seconds(timeoutSeconds))
        return GameEvents(events: [], timedOut: true)
    }

    public func createGame(color: Seat, setup: LobbySetup) async throws -> Lobby {
        made += 1
        return save(Self.lobby(id: "demo-lobby-\(made)", seats: [color], setup: setup))
    }

    public func join(_ instanceId: String, color: Seat) async throws {
        let lobby = try found(instanceId)
        _ = save(Self.lobby(id: instanceId, seats: lobby.seats.map(\.color) + [color], setup: lobby.setup))
    }

    public func leave(_ instanceId: String, color: Seat?) async throws -> Lobby {
        let lobby = try found(instanceId)
        return save(Self.lobby(id: instanceId, seats: lobby.seats.map(\.color).filter { color != nil && $0 != color }, setup: lobby.setup))
    }

    public func configure(_ instanceId: String, setup: LobbySetup) async throws -> Lobby {
        let lobby = try found(instanceId)
        return save(Self.lobby(id: instanceId, seats: lobby.seats.map(\.color), setup: setup))
    }

    /// The start of a demo lobby opens the demo town.
    public func start(_ instanceId: String) async throws {
        _ = try found(instanceId)
        lobbies[instanceId] = nil
    }

    func found(_ instanceId: String) throws -> Lobby {
        guard let lobby = lobbies[instanceId] else { throw MCPError.tool("Instance \(instanceId) not found.") }
        return lobby
    }

    func save(_ lobby: Lobby) -> Lobby {
        lobbies[lobby.instanceId] = lobby
        return lobby
    }

    /// In the demo, all seats are seats of this player.
    static func lobby(id: String, seats: [Seat], setup: LobbySetup) -> Lobby {
        let players = max(seats.count, 1)
        return Lobby(
            instanceId: id,
            isOwner: true,
            config: GameConfig(
                players: players, length: players == 1 ? "long" : setup.length, country: setup.country,
                variant: players == 1 ? setup.variant : nil
            ),
            seats: seats.map { LobbySeat(color: $0, isMe: true) },
            myColors: seats,
            freeColors: Seat.allCases.filter { !seats.contains($0) },
            canStart: !seats.isEmpty
        )
    }
}
