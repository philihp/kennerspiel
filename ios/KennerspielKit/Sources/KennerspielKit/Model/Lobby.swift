import Foundation

/// The mode of a game: what the CONFIG command holds, without the number of players.
/// The server adds the number of players from the seats, and the engine on the server is the judge of a mode.
public struct LobbySetup: Equatable, Hashable, Sendable {
    public var country: String
    public var length: String
    /// A solo rule variant: "robbins" or "robbins!".
    public var variant: String?

    public init(country: String = "france", length: String = "long", variant: String? = nil) {
        self.country = country
        self.length = length
        self.variant = variant
    }

    /// The name that the lobby shows for a mode.
    public func title(players: Int) -> String {
        switch (variant ?? "", length, players) {
        case ("robbins", _, _): "\(country.capitalized) (Robbins)"
        case ("robbins!", _, _): "\(country.capitalized) (Robbins, aggressive)"
        case (_, "short", _): "\(country.capitalized) (short)"
        case (_, _, 2): "\(country.capitalized) (long)"
        default: country.capitalized
        }
    }

    /// The modes that the lobby offers for a number of players. These are the choices of the website lobby.
    /// This list is not a rule: the server refuses a mode that the engine does not accept.
    public static func choices(players: Int) -> [LobbySetup] {
        players <= 1
            ? [LobbySetup(), LobbySetup(variant: "robbins"), LobbySetup(variant: "robbins!")]
            : [LobbySetup(), LobbySetup(length: "short")]
    }
}

public struct LobbySeat: Decodable, Equatable, Sendable {
    public let color: Seat
    public let isMe: Bool

    enum CodingKeys: String, CodingKey {
        case color
        case isMe = "is_me"
    }

    public init(color: Seat, isMe: Bool) {
        self.color = color
        self.isMe = isMe
    }
}

/// A game that did not start: its seats and its mode. This is the reply of `create_game`, `configure_game`,
/// `leave_game`, and of `get_game` before the start.
public struct Lobby: Decodable, Equatable, Sendable {
    public let instanceId: String
    public let isOwner: Bool
    public let config: GameConfig?
    public let seats: [LobbySeat]
    public let myColors: [Seat]
    public let freeColors: [Seat]
    public let canStart: Bool

    enum CodingKeys: String, CodingKey {
        case instanceId = "instance_id"
        case isOwner = "is_owner"
        case config, seats
        case myColors = "my_colors"
        case freeColors = "free_colors"
        case canStart = "can_start"
    }

    public init(
        instanceId: String, isOwner: Bool, config: GameConfig?, seats: [LobbySeat], myColors: [Seat],
        freeColors: [Seat], canStart: Bool
    ) {
        self.instanceId = instanceId
        self.isOwner = isOwner
        self.config = config
        self.seats = seats
        self.myColors = myColors
        self.freeColors = freeColors
        self.canStart = canStart
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        instanceId = try container.decode(String.self, forKey: .instanceId)
        isOwner = try container.decodeIfPresent(Bool.self, forKey: .isOwner) ?? false
        config = try container.decodeIfPresent(GameConfig.self, forKey: .config)
        // Decode the seats into a local value first: the closure below must not read self before init ends.
        let decodedSeats = try container.decodeIfPresent([LobbySeat].self, forKey: .seats) ?? []
        seats = decodedSeats
        myColors = try container.decodeIfPresent([Seat].self, forKey: .myColors) ?? []
        freeColors = try container.decodeIfPresent([Seat].self, forKey: .freeColors)
            ?? Seat.allCases.filter { seat in !(decodedSeats.contains { $0.color == seat }) }
        canStart = try container.decodeIfPresent(Bool.self, forKey: .canStart) ?? false
    }

    public var setup: LobbySetup {
        config.map { LobbySetup(country: $0.country, length: $0.length, variant: $0.variant) } ?? LobbySetup()
    }

    public func seat(_ color: Seat) -> LobbySeat? {
        seats.first { $0.color == color }
    }
}
