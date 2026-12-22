import Foundation

/// A place in a player's landscape, in the coordinates that commands use ("col row").
public struct LandPoint: Hashable, Comparable, Identifiable, Sendable {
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

    public var id: LandPoint { self }
    public var grid: GridPoint { GridPoint(x: Double(col), y: Double(row)) }
    public var token: String { "\(col) \(row)" }
}

/// A continuous point on the land grid: x is the column and y is the row. The centre of a cell has integer values.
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

    /// The cell that holds this point.
    public var cell: LandPoint { LandPoint(col: Int(x.rounded()), row: Int(y.rounded())) }
}

/// A point of a drawing: of the world (in design units), of the view (in points), or of a tile canvas.
public struct ScreenPoint: Equatable, Sendable {
    public var x: Double
    public var y: Double

    public init(x: Double, y: Double) {
        self.x = x
        self.y = y
    }

    public static func + (lhs: ScreenPoint, rhs: ScreenPoint) -> ScreenPoint {
        ScreenPoint(x: lhs.x + rhs.x, y: lhs.y + rhs.y)
    }

    public static func - (lhs: ScreenPoint, rhs: ScreenPoint) -> ScreenPoint {
        ScreenPoint(x: lhs.x - rhs.x, y: lhs.y - rhs.y)
    }
}

/// A rectangle of a drawing.
public struct ScreenRect: Equatable, Sendable {
    public var x: Double
    public var y: Double
    public var width: Double
    public var height: Double

    public init(x: Double, y: Double, width: Double, height: Double) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }

    public func intersects(_ other: ScreenRect) -> Bool {
        x < other.x + other.width && other.x < x + width && y < other.y + other.height && other.y < y + height
    }

    public func insetBy(_ d: Double) -> ScreenRect {
        ScreenRect(x: x + d, y: y + d, width: width - 2 * d, height: height - 2 * d)
    }

    public func union(_ other: ScreenRect) -> ScreenRect {
        let (x0, y0) = (min(x, other.x), min(y, other.y))
        let (x1, y1) = (max(x + width, other.x + other.width), max(y + height, other.y + other.height))
        return ScreenRect(x: x0, y: y0, width: x1 - x0, height: y1 - y0)
    }
}

/// The isometric projection of the tile standard (version 1), in design units.
/// The orientation is that of the Charter map look: mountains at the back left, sea at the front right.
/// More columns go to the upper left of the screen. More rows go to the upper right.
public struct Iso: Equatable, Sendable {
    public let tileWidth: Double
    public let tileHeight: Double
    /// The height on the screen of one tile side that goes straight up.
    public let rise: Double
    /// The size of the canvas of a tile, and the place of the centre of the ground diamond in it.
    public let canvas: ScreenPoint
    public let anchor: ScreenPoint

    public init(
        tileWidth: Double = 256,
        tileHeight: Double = 128,
        rise: Double = 160,
        canvas: ScreenPoint = ScreenPoint(x: 256, y: 384),
        anchor: ScreenPoint = ScreenPoint(x: 128, y: 320)
    ) {
        self.tileWidth = tileWidth
        self.tileHeight = tileHeight
        self.rise = rise
        self.canvas = canvas
        self.anchor = anchor
    }

    /// The place of a grid point on the ground of the world.
    public func world(_ point: GridPoint) -> ScreenPoint {
        ScreenPoint(
            x: (point.y - point.x) * tileWidth / 2,
            y: -(point.x + point.y) * tileHeight / 2
        )
    }

    /// The grid point below a place of the world.
    public func grid(_ point: ScreenPoint) -> GridPoint {
        let across = point.x / (tileWidth / 2)
        let up = -point.y / (tileHeight / 2)
        return GridPoint(x: (up - across) / 2, y: (up + across) / 2)
    }

    /// Where the canvas of the tile of a cell goes in the world.
    public func canvasRect(_ point: LandPoint) -> ScreenRect {
        let centre = world(point.grid)
        return ScreenRect(x: centre.x - anchor.x, y: centre.y - anchor.y, width: canvas.x, height: canvas.y)
    }

    /// The four corners of the ground diamond of a cell: far, right, near, left.
    public func diamond(_ point: LandPoint, inset: Double = 1) -> [ScreenPoint] {
        let centre = world(point.grid)
        let (w, h) = (tileWidth / 2 * inset, tileHeight / 2 * inset)
        return [
            ScreenPoint(x: centre.x, y: centre.y - h),
            ScreenPoint(x: centre.x + w, y: centre.y),
            ScreenPoint(x: centre.x, y: centre.y + h),
            ScreenPoint(x: centre.x - w, y: centre.y),
        ]
    }
}

/// The tile standard gives places in a tile as (u, v): 0 at the far corner of the diamond and 1 at the near edges.
/// u goes to the lower right and v goes to the lower left.
public enum TileSpace {
    /// The grid point of a place (u, v) in the tile of a cell.
    public static func grid(u: Double, v: Double, in cell: LandPoint) -> GridPoint {
        GridPoint(x: Double(cell.col) + 0.5 - u, y: Double(cell.row) + 0.5 - v)
    }

    /// The place (u, v) of a grid point in the tile of its cell.
    public static func local(_ point: GridPoint) -> (u: Double, v: Double) {
        let cell = point.cell
        return (0.5 - (point.x - Double(cell.col)), 0.5 - (point.y - Double(cell.row)))
    }

    /// The walk strip is the part of a tile where v is more than this. No tall art is there.
    public static let walkStrip = 0.75
    /// The middle of the lane on the walk strip.
    public static let lane = 0.875
}
