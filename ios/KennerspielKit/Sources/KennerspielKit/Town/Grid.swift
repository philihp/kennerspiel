import Foundation

/// A place in a player's landscape, in the coordinates that commands use ("col row").
public struct LandPoint: Hashable, Comparable, Sendable {
    public let col: Int
    public let row: Int

    public init(col: Int, row: Int) {
        self.col = col
        self.row = row
    }

    /// The engine keeps the landscape in an array: `landscape[row + offset][col + 2]`.
    public static let colShift = 2

    public static func < (lhs: LandPoint, rhs: LandPoint) -> Bool {
        (lhs.row, lhs.col) < (rhs.row, rhs.col)
    }

    public var grid: GridPoint { GridPoint(x: Double(col), y: Double(row)) }
    public var token: String { "\(col) \(row)" }
}

/// A continuous point on the land grid. The monk walks on these.
public struct GridPoint: Equatable, Sendable {
    public var x: Double
    public var y: Double

    public init(x: Double, y: Double) {
        self.x = x
        self.y = y
    }

    public func distance(to other: GridPoint) -> Double {
        ((other.x - x) * (other.x - x) + (other.y - y) * (other.y - y)).squareRoot()
    }

    public func lerp(to other: GridPoint, _ t: Double) -> GridPoint {
        GridPoint(x: x + (other.x - x) * t, y: y + (other.y - y) * t)
    }

    public var nearest: LandPoint { LandPoint(col: Int(x.rounded()), row: Int(y.rounded())) }
}

public struct ScreenPoint: Equatable, Sendable {
    public var x: Double
    public var y: Double

    public init(x: Double, y: Double) {
        self.x = x
        self.y = y
    }
}

/// The isometric projection of the Charter map look. A tile is a diamond, two times as wide as it is high.
public struct Iso: Equatable, Sendable {
    public let tileWidth: Double
    public let tileHeight: Double

    public init(tileWidth: Double = 96, tileHeight: Double = 48) {
        self.tileWidth = tileWidth
        self.tileHeight = tileHeight
    }

    public func screen(_ point: GridPoint) -> ScreenPoint {
        ScreenPoint(
            x: (point.x - point.y) * tileWidth / 2,
            y: (point.x + point.y) * tileHeight / 2
        )
    }

    public func grid(_ point: ScreenPoint) -> GridPoint {
        let u = point.x / (tileWidth / 2)
        let v = point.y / (tileHeight / 2)
        return GridPoint(x: (v + u) / 2, y: (v - u) / 2)
    }

    /// The four corners of the diamond of a tile: top, right, bottom, left.
    public func diamond(_ point: LandPoint) -> [ScreenPoint] {
        let center = screen(point.grid)
        return [
            ScreenPoint(x: center.x, y: center.y - tileHeight / 2),
            ScreenPoint(x: center.x + tileWidth / 2, y: center.y),
            ScreenPoint(x: center.x, y: center.y + tileHeight / 2),
            ScreenPoint(x: center.x - tileWidth / 2, y: center.y),
        ]
    }
}
