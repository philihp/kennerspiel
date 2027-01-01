import Foundation
import Observation

/// The lobby of one game on the screen: seats, mode, and the start. Each change is a record that the service writes.
/// The mode and the number of players are in the first record of the game, thus the lobby cannot change them.
@MainActor
@Observable
public final class LobbyStore {
    public let instanceId: String
    let service: any GameServing

    public private(set) var lobby: Lobby?
    /// True when the game started. Then the screen goes to the town.
    public private(set) var started = false
    public private(set) var busy = false
    public var message: String?

    public init(instanceId: String, service: any GameServing, lobby: Lobby? = nil) {
        self.instanceId = instanceId
        self.service = service
        self.lobby = lobby
    }

    public var mySeat: Seat? { lobby?.myColors.first }
    /// The number of seats that are free. The game can start when it is 0.
    public var seatsLeft: Int { max(0, (lobby?.config?.players ?? 0) - (lobby?.seats.count ?? 0)) }

    public func load() async {
        await attempt {
            let snapshot = try await self.service.game(self.instanceId)
            self.started = snapshot.hasStarted
            self.lobby = snapshot.lobby ?? self.lobby
        }
    }

    /// Reads the lobby again and again, because other players can take seats. It stops when the game starts.
    public func watch(every seconds: Double = 3) async {
        while !Task.isCancelled, !started {
            await load()
            try? await Task.sleep(for: .seconds(seconds))
        }
    }

    /// A tap on a seat: take the seat if it is free. A player keeps a seat: the record of the seat stays in the game.
    public func tapped(_ seat: Seat) async {
        guard let lobby, !busy, lobby.freeColors.contains(seat) else { return }
        await change { try await self.service.join(self.instanceId, color: seat) }
    }

    public func start() async {
        await change { try await self.service.start(self.instanceId) }
    }

    func change(_ action: @escaping @MainActor () async throws -> Void) async {
        busy = true
        defer { busy = false }
        await attempt(action)
        await load()
    }

    func attempt(_ action: @MainActor () async throws -> Void) async {
        do {
            try await action()
        } catch {
            message = error.localizedDescription
        }
    }
}

/// The hall: the games of this player, and the making of a new game.
@MainActor
@Observable
public final class HallStore {
    let service: any GameServing

    public private(set) var games: [GameListing] = []
    public private(set) var loaded = false
    public private(set) var busy = false
    public var message: String?
    /// True if the session of the account ended. Then the app asks the player to sign in again.
    public private(set) var unauthorized = false

    public init(service: any GameServing) {
        self.service = service
    }

    public func load() async {
        do {
            games = try await service.listMyGames(onlyMyTurn: false)
            loaded = true
        } catch ServerError.unauthorized {
            unauthorized = true
        } catch {
            message = error.localizedDescription
        }
    }

    /// Reads a game from the address of one of its records, for example from an invite link.
    /// The id of the game is in the result: it is the address of the first record of the game.
    public func open(_ uri: String) async -> GameSnapshot? {
        busy = true
        defer { busy = false }
        do {
            return try await service.game(uri)
        } catch {
            message = error.localizedDescription
            return nil
        }
    }

    /// Makes a new game, with a seat for this player. Returns its lobby.
    public func create(color: Seat = .red, players: Int = 1, setup: LobbySetup = LobbySetup()) async -> Lobby? {
        busy = true
        defer { busy = false }
        do {
            return try await service.createGame(color: color, players: players, setup: setup)
        } catch {
            message = error.localizedDescription
            return nil
        }
    }
}
