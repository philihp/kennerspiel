import Foundation

// A data copy of the engine state, as `get_game` with detail "full" sends it.
// These types hold data only. The rules stay in the engine on the server.

public enum Seat: String, Codable, CaseIterable, Sendable {
    case red, green, blue, white

    /// The engine writes a colour as one letter.
    public init?(engine: String) {
        switch engine {
        case "R": self = .red
        case "G": self = .green
        case "B": self = .blue
        case "W": self = .white
        default: return nil
        }
    }
}

public enum Terrain: String, Sendable {
    case hillside = "H"
    case plains = "P"
    case coast = "C"
    case water = "W"
    case mountain = "M"
    case belowMountain = "."
}

/// One cell of a landscape. The engine sends `[land, erection, clergy]`, and each part can be null.
public struct Tile: Decodable, Equatable, Sendable {
    public let land: String?
    public let erection: String?
    public let clergy: String?

    public init(land: String?, erection: String? = nil, clergy: String? = nil) {
        self.land = land
        self.erection = erection
        self.clergy = clergy
    }

    public init(from decoder: Decoder) throws {
        var container = try decoder.unkeyedContainer()
        let parts = try (0 ..< 3).map { _ -> String? in
            container.isAtEnd ? nil : try container.decodeIfPresent(String.self)
        }
        self.init(land: parts[0], erection: parts[1], clergy: parts[2])
    }

    public var terrain: Terrain? { land.flatMap(Terrain.init(rawValue:)) }
    public var isForest: Bool { erection == "LFO" }
    public var isMoor: Bool { erection == "LMO" }
    /// A building or a settlement, and not a forest or a moor.
    public var structure: String? { erection.flatMap { $0 == "LFO" || $0 == "LMO" ? nil : $0 } }
}

public struct Tableau: Decodable, Equatable, Sendable {
    public let color: String
    public let clergy: [String]
    public let settlements: [String]
    public let landscape: [[Tile]]
    public let landscapeOffset: Int
    public let wonders: Int
    public let resources: [String: Int]

    enum CodingKeys: String, CodingKey {
        case color, clergy, settlements, landscape, landscapeOffset, wonders
    }

    public static let resourceKeys = [
        "peat", "penny", "clay", "wood", "grain", "sheep", "stone", "flour", "grape", "nickel", "malt",
        "coal", "book", "ceramic", "whiskey", "straw", "meat", "ornament", "bread", "wine", "beer", "reliquary",
    ]

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        color = try container.decode(String.self, forKey: .color)
        clergy = try container.decodeIfPresent([String].self, forKey: .clergy) ?? []
        settlements = try container.decodeIfPresent([String].self, forKey: .settlements) ?? []
        landscape = try container.decode([[Tile]].self, forKey: .landscape)
        landscapeOffset = try container.decode(Int.self, forKey: .landscapeOffset)
        wonders = try container.decodeIfPresent(Int.self, forKey: .wonders) ?? 0
        let all = try decoder.container(keyedBy: AnyKey.self)
        resources = Dictionary(
            uniqueKeysWithValues: Self.resourceKeys.map { key in
                (key, (try? all.decodeIfPresent(Int.self, forKey: AnyKey(key))) ?? 0)
            }
        )
    }

    public var seat: Seat? { Seat(engine: color) }
}

struct AnyKey: CodingKey {
    let stringValue: String
    let intValue: Int? = nil
    init(_ string: String) { stringValue = string }
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue _: Int) { return nil }
}

public struct Rondel: Decodable, Equatable, Sendable {
    public let pointingBefore: Int
    public let tokens: [String: Int]

    public static let tokenKeys = ["wood", "clay", "coin", "joker", "grain", "peat", "sheep", "grape", "stone"]

    public init(from decoder: Decoder) throws {
        let all = try decoder.container(keyedBy: AnyKey.self)
        pointingBefore = try all.decode(Int.self, forKey: AnyKey("pointingBefore"))
        tokens = Self.tokenKeys.reduce(into: [:]) { accum, key in
            if let position = try? all.decodeIfPresent(Int.self, forKey: AnyKey(key)) { accum[key] = position }
        }
    }
}

public struct Frame: Decodable, Equatable, Sendable {
    public let round: Int
    public let startingPlayer: Int
    public let settlementRound: String
    public let currentPlayerIndex: Int
    public let activePlayerIndex: Int
    public let mainActionUsed: Bool
    public let bonusActions: [String]
    public let neutralBuildingPhase: Bool
}

public struct GameConfig: Decodable, Equatable, Sendable {
    public let players: Int
    public let length: String
    public let country: String
    public let variant: String?
}

public struct GameState: Decodable, Equatable, Sendable {
    public let status: String
    public let config: GameConfig?
    public let rondel: Rondel?
    public let wonders: Int?
    public let players: [Tableau]?
    public let buildings: [String]?
    public let plotPurchasePrices: [Int]?
    public let districtPurchasePrices: [Int]?
    public let frame: Frame?

    public var activePlayer: Tableau? { frame.flatMap { players?[safe: $0.activePlayerIndex] } }
    public var activeSeat: Seat? { activePlayer?.seat }
    public var isFinished: Bool { status == "FINISHED" }
}

/// The reply of `get_game` with detail "full".
public struct GameSnapshot: Decodable, Equatable, Sendable {
    public let instanceId: String
    public let myColors: [Seat]
    public let state: GameState?
    public let status: String?

    enum CodingKeys: String, CodingKey {
        case instanceId = "instance_id"
        case myColors = "my_colors"
        case state, status
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        instanceId = try container.decode(String.self, forKey: .instanceId)
        myColors = try container.decodeIfPresent([Seat].self, forKey: .myColors) ?? []
        state = try container.decodeIfPresent(GameState.self, forKey: .state)
        status = try container.decodeIfPresent(String.self, forKey: .status) ?? state?.status
    }

    public var myTurn: Bool { isMine(state?.activeSeat) }

    func isMine(_ seat: Seat?) -> Bool { seat.map { myColors.contains($0) } ?? false }

    /// The tableau to show: my active seat, else my first seat, else the first player.
    public var myTableau: Tableau? {
        let players = state?.players ?? []
        let mine = players.filter { isMine($0.seat) }
        return mine.first { $0.seat == state?.activeSeat } ?? mine.first ?? players.first
    }
}

public struct GameListing: Decodable, Equatable, Identifiable, Sendable {
    public let instanceId: String
    public let myColors: [Seat]
    public let status: String
    public let activeColor: Seat?
    public let myTurn: Bool
    public let moveCount: Int
    public let updatedAt: String

    public var id: String { instanceId }

    enum CodingKeys: String, CodingKey {
        case instanceId = "instance_id"
        case myColors = "my_colors"
        case status
        case activeColor = "active_color"
        case myTurn = "my_turn"
        case moveCount = "move_count"
        case updatedAt = "updated_at"
    }
}

public struct LegalMoves: Decodable, Equatable, Sendable {
    public let myTurn: Bool
    public let partial: [String]
    public let partialIsCompleteCommand: Bool
    public let completions: [String]

    enum CodingKeys: String, CodingKey {
        case myTurn = "my_turn"
        case partial
        case partialIsCompleteCommand = "partial_is_complete_command"
        case completions
    }

    public init(myTurn: Bool, partial: [String], partialIsCompleteCommand: Bool, completions: [String]) {
        self.myTurn = myTurn
        self.partial = partial
        self.partialIsCompleteCommand = partialIsCompleteCommand
        self.completions = completions
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        myTurn = try container.decodeIfPresent(Bool.self, forKey: .myTurn) ?? false
        partial = try container.decodeIfPresent([String].self, forKey: .partial) ?? []
        partialIsCompleteCommand = try container.decodeIfPresent(Bool.self, forKey: .partialIsCompleteCommand) ?? false
        completions = try container.decodeIfPresent([String].self, forKey: .completions) ?? []
    }
}

public struct GameEvent: Decodable, Equatable, Sendable {
    public let instanceId: String
    public let moveCount: Int
    public let latestCommand: String?

    enum CodingKeys: String, CodingKey {
        case instanceId = "instance_id"
        case moveCount = "move_count"
        case latestCommand = "latest_command"
    }
}

public struct GameEvents: Decodable, Equatable, Sendable {
    public let events: [GameEvent]
    public let timedOut: Bool

    enum CodingKeys: String, CodingKey {
        case events
        case timedOut = "timed_out"
    }
}

extension Array {
    subscript(safe index: Int) -> Element? { indices.contains(index) ? self[index] : nil }
}
