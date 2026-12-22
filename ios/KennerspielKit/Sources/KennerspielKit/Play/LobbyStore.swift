import Foundation
import Observation

/// The lobby of one game on the screen: seats, mode, and the start. All changes go to the server.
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
    public var choices: [LobbySetup] { LobbySetup.choices(players: lobby?.seats.count ?? 1) }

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

    /// A tap on a seat: take a free seat (and give up the old one), or give up the seat of this player.
    public func tapped(_ seat: Seat) async {
        guard let lobby, !busy else { return }
        let mine = lobby.myColors
        if mine.contains(seat) { return await change { _ = try await self.service.leave(self.instanceId, color: seat) } }
        guard lobby.seat(seat) == nil else { return }
        await change {
            try await self.service.join(self.instanceId, color: seat)
            if let old = mine.first { _ = try await self.service.leave(self.instanceId, color: old) }
        }
    }

    public func choose(_ setup: LobbySetup) async {
        await change { _ = try await self.service.configure(self.instanceId, setup: setup) }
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
    /// True if the server refused the token. Then the app asks the player to sign in again.
    public private(set) var unauthorized = false

    public init(service: any GameServing) {
        self.service = service
    }

    public func load() async {
        do {
            games = try await service.listMyGames(onlyMyTurn: false)
            loaded = true
        } catch MCPError.unauthorized {
            unauthorized = true
        } catch {
            message = error.localizedDescription
        }
    }

    /// Makes a new game on the server, with a seat for this player. Returns its lobby.
    public func create(color: Seat = .red, setup: LobbySetup = LobbySetup()) async -> Lobby? {
        busy = true
        defer { busy = false }
        do {
            return try await service.createGame(color: color, setup: setup)
        } catch {
            message = error.localizedDescription
            return nil
        }
    }
}
