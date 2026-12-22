import Foundation

/// A layer of a tile. The ground layer is flat. The object layer is the tall art.
public enum TileLayer: String, CaseIterable, Sendable {
    case ground, object
}

/// The manifest of the tiles (`tileset.json`): the numbers of the tile standard and the data of each tile.
/// The app draws the town from this data. A tile with `placeholder` is a model that waits for its final art.
public struct Tileset: Decodable, Equatable, Sendable {
    public struct Level: Decodable, Equatable, Sendable {
        public let lod: Int
        public let dir: String
        /// This level applies while a tile is narrower than this on the screen, in points. The last level has no limit.
        public let belowTileWidth: Double?
        public let maxElements: Int
    }

    public struct Standard: Decodable, Equatable, Sendable {
        public let tileWidth: Double
        public let tileHeight: Double
        public let rise: Double
        public let canvas: [Double]
        public let anchor: [Double]
        public let lods: [Level]

        public var iso: Iso {
            Iso(
                tileWidth: tileWidth, tileHeight: tileHeight, rise: rise,
                canvas: ScreenPoint(x: canvas[safe: 0] ?? 256, y: canvas[safe: 1] ?? 384),
                anchor: ScreenPoint(x: anchor[safe: 0] ?? 128, y: anchor[safe: 1] ?? 320)
            )
        }
    }

    public struct Entry: Decodable, Equatable, Identifiable, Sendable {
        public let id: String
        public let name: String
        public let kind: String
        public let codes: [String]?
        public let layers: [String]?
        /// The area that the object layer stands on: [u0, v0, u1, v1].
        public let footprint: [Double]?
        public let height: Double?
        /// Where an actor stands to use the building: [u, v].
        public let door: [Double]?
        public let placeholder: Bool?

        public var isPlaceholder: Bool { placeholder ?? false }
        public func has(_ layer: TileLayer) -> Bool { layers?.contains(layer.rawValue) ?? true }
    }

    public let version: Int
    public let standard: Standard
    /// From an engine code or a land letter to a tile id.
    public let codes: [String: String]
    public let tiles: [Entry]

    public static let lane = "lane"

    public func entry(_ id: String) -> Entry? {
        tiles.first { $0.id == id }
    }

    /// The tile of an engine code ("G01", "LR1", "SB4", "LFO") or of a land letter ("P").
    public func tile(for code: String) -> Entry? {
        codes[code].flatMap(entry)
    }

    public func tile(for terrain: Terrain) -> Entry? {
        tile(for: terrain.rawValue)
    }

    /// The level of detail for a width of a tile on the screen. Each level is a complete drawing: draw one only.
    public func level(forTileWidth width: Double) -> Level? {
        standard.lods.first { level in level.belowTileWidth.map { width < $0 } ?? true } ?? standard.lods.last
    }

    /// The path of a file of a tile, from the folder of the manifest.
    public func file(_ id: String, _ layer: TileLayer, _ level: Level) -> String {
        "\(level.dir)/\(id)-\(layer.rawValue).svg"
    }

    /// The seat that the code of a card names: "LR1" and "SR4" are red. Other cards have no seat in their code.
    public static func seat(inCode code: String) -> Seat? {
        guard code.count == 3, let first = code.first, "LS".contains(first) else { return nil }
        return Seat(engine: String(code.dropFirst().prefix(1)))
    }
}

public extension Tileset.Entry {
    /// The door in the tile, or the middle of the walk strip for a tile with no door.
    var doorU: Double { door?[safe: 0] ?? 0.5 }

    /// An actor at (u, v) in the cell of this tile is in front of the object if u or v is more than the footprint.
    func isInFront(u: Double, v: Double) -> Bool {
        guard let footprint, footprint.count == 4 else { return true }
        return u > footprint[2] || v > footprint[3]
    }
}
