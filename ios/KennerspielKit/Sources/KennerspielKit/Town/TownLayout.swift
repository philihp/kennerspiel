import Foundation

/// One cell of the town as the screen shows it.
public struct TownCell: Equatable, Identifiable, Sendable {
    public let point: LandPoint
    public let tile: Tile?
    /// The land is there from the start. Land that the player has not bought is an ink map (locked).
    public let terrain: Terrain
    public let locked: Bool

    public var id: LandPoint { point }
}

extension LandPoint: Identifiable {
    public var id: LandPoint { self }
}

public enum TownLayout {
    /// Columns of a landscape, in command coordinates: two coast columns, five district columns, two mountain columns.
    public static let cols = -2 ... 6

    /// All cells to draw: the owned rows, plus one locked row above and below that a permit can open.
    /// The order is back to front, so that a near cell covers a far cell.
    public static func cells(_ tableau: Tableau) -> [TownCell] {
        let firstRow = -tableau.landscapeOffset - 1
        let lastRow = tableau.landscape.count - tableau.landscapeOffset
        return (firstRow ... lastRow)
            .flatMap { row in cols.map { col in LandPoint(col: col, row: row) } }
            .map { point in cell(point, tile: tile(tableau, point)) }
            .sorted(by: depthOrder)
    }

    public static func tile(_ tableau: Tableau, _ point: LandPoint) -> Tile? {
        tableau.landscape[safe: point.row + tableau.landscapeOffset]?[safe: point.col + LandPoint.colShift]
    }

    static func cell(_ point: LandPoint, tile: Tile?) -> TownCell {
        let terrain = tile?.terrain
        return TownCell(point: point, tile: tile, terrain: terrain ?? defaultTerrain(point), locked: terrain == nil)
    }

    /// The look of land that nobody has bought yet: coast on the left, mountain on the right.
    static func defaultTerrain(_ point: LandPoint) -> Terrain {
        switch point.col {
        case ...(-2): .water
        case -1: .coast
        case 5: .mountain
        case 6...: .belowMountain
        default: .plains
        }
    }

    static func depthOrder(_ a: TownCell, _ b: TownCell) -> Bool {
        let (da, db) = (a.point.col + a.point.row, b.point.col + b.point.row)
        return da == db ? a.point.col < b.point.col : da < db
    }

    /// Where a card is in the landscape, for example the Cloister Office that the wisp visits.
    public static func find(_ code: String, in tableau: Tableau) -> LandPoint? {
        cells(tableau).first { $0.tile?.erection == code }?.point
    }

    /// The Cloister Office of a player is "LR3", "LG3", "LB3" or "LW3".
    public static func cloisterOffice(_ tableau: Tableau) -> LandPoint? {
        find("L\(tableau.color)3", in: tableau)
    }
}
