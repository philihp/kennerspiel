import Foundation

/// The address and the content hash of a record. A reply names the record before it with the two.
public struct RecordRef: Codable, Equatable, Sendable {
    public let uri: String
    public let cid: String

    public init(uri: String, cid: String) {
        self.uri = uri
        self.cid = cid
    }

    /// The account that wrote a record: the first part of its address, at://<did>/<collection>/<key>.
    public static func author(of uri: String) -> String? {
        guard uri.hasPrefix("at://") else { return nil }
        return uri.dropFirst("at://".count).split(separator: "/").first.map(String.init)
    }

    /// The last part of the address of a record. It is short, and enough to tell two games apart on the screen.
    public static func key(of uri: String) -> String {
        uri.split(separator: "/").last.map(String.init) ?? uri
    }
}

/// The state of a game at one record, as the website gives it (`GET /api/at/thread`). The website reads the
/// records of the game from the network and replays them with the game engine. The app has no engine.
public struct ThreadView: Decodable, Equatable, Sendable {
    public struct SeatOf: Decodable, Equatable, Sendable {
        /// The letter of the engine: R, G, B or W.
        public let color: String
        public let did: String
    }

    /// What a game that did not start offers.
    public struct Waiting: Decodable, Equatable, Sendable {
        public let freeColors: [String]
        /// The accounts that can start the game.
        public let canStart: [String]
        public let startCommand: String?

        enum CodingKeys: String, CodingKey {
            case freeColors = "free_colors"
            case canStart = "can_start"
            case startCommand = "start_command"
        }
    }

    /// The first record of the game. Its address is the id of the game in the app.
    public let root: RecordRef
    /// The last record of this line. The next record is a reply to it.
    public let tip: RecordRef
    /// The record before `tip`.
    public let parent: RecordRef?
    /// "lobby", "playing" or "finished".
    public let phase: String
    public let config: GameConfig?
    public let seats: [SeatOf]
    /// The accounts that can make the next move.
    public let movers: [String]
    public let commands: [String]
    /// In such a variant, each command ends with its time, and the time is the source of the random draws.
    public let usesTimestamps: Bool
    /// The rules of the game, such as `kennerspiel/ora@0.22.0`. The website replays the game with the engine of
    /// these rules, thus the app sends them with the commands when it asks for the legal moves.
    public let rules: String?
    public let lobby: Waiting?
    public let state: GameState?

    enum CodingKeys: String, CodingKey {
        case root, tip, parent, phase, config, seats, movers, commands
        case usesTimestamps = "uses_timestamps"
        case rules, lobby, state
    }

    /// Only the two records and the phase are necessary. A view of a game that did not start has no state,
    /// and a view of a game that started has no lobby.
    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        root = try container.decode(RecordRef.self, forKey: .root)
        tip = try container.decode(RecordRef.self, forKey: .tip)
        parent = try container.decodeIfPresent(RecordRef.self, forKey: .parent)
        phase = try container.decode(String.self, forKey: .phase)
        config = try container.decodeIfPresent(GameConfig.self, forKey: .config)
        seats = try container.decodeIfPresent([SeatOf].self, forKey: .seats) ?? []
        movers = try container.decodeIfPresent([String].self, forKey: .movers) ?? []
        commands = try container.decodeIfPresent([String].self, forKey: .commands) ?? []
        usesTimestamps = try container.decodeIfPresent(Bool.self, forKey: .usesTimestamps) ?? false
        rules = try container.decodeIfPresent(String.self, forKey: .rules)
        lobby = try container.decodeIfPresent(Waiting.self, forKey: .lobby)
        state = try container.decodeIfPresent(GameState.self, forKey: .state)
    }

    public var isLobby: Bool { phase == "lobby" }

    public func colors(of did: String) -> [Seat] {
        seats.filter { $0.did == did }.compactMap { Seat(engine: $0.color) }
    }

    public func canMove(_ did: String) -> Bool { movers.contains(did) }

    /// The lobby, as the lobby screen shows it to an account.
    public func lobby(for did: String) -> Lobby {
        Lobby(
            instanceId: root.uri,
            isOwner: RecordRef.author(of: root.uri) == did,
            config: config,
            seats: seats.compactMap { seat in Seat(engine: seat.color).map { LobbySeat(color: $0, isMe: seat.did == did) } },
            myColors: colors(of: did),
            freeColors: (lobby?.freeColors ?? []).compactMap { Seat(engine: $0) },
            canStart: lobby?.canStart.contains(did) ?? false
        )
    }

    /// The game, as the town shows it to an account. Before the start it has the lobby and no state.
    public func snapshot(for did: String) -> GameSnapshot {
        GameSnapshot(
            instanceId: root.uri,
            myColors: colors(of: did),
            state: isLobby ? nil : state,
            status: isLobby ? "SETUP" : state?.status,
            lobby: isLobby ? lobby(for: did) : nil
        )
    }
}
