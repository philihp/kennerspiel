import Foundation

/// One cell of an estate as the screen shows it.
public struct EstateCell: Equatable, Identifiable, Sendable {
    public let point: LandPoint
    /// What the engine has in this cell. It is nil for land that the player did not buy.
    public let land: LandCell?
    public let terrain: Terrain
    /// The land is there from the start. Land that the player did not buy is an ink map (locked).
    public let locked: Bool

    public var id: LandPoint { point }

    public init(point: LandPoint, land: LandCell?, terrain: Terrain, locked: Bool) {
        self.point = point
        self.land = land
        self.terrain = terrain
        self.locked = locked
    }
}

/// The land of one player: the cells that the engine sent, and the locked land around them.
public enum Estate {
    /// Columns of a landscape, in command coordinates: two coast columns, five district columns, two mountain columns.
    public static let cols = -2 ... 6
    /// The district columns. The lane is on them.
    public static let districtCols = 0 ... 4

    /// All cells to show: the rows that the player has, and locked rows above and below that a permit can open.
    public static func cells(_ tableau: Tableau, margin: Int = 1) -> [EstateCell] {
        let firstRow = -tableau.landscapeOffset - margin
        let lastRow = tableau.landscape.count - tableau.landscapeOffset - 1 + margin
        return (firstRow ... lastRow)
            .flatMap { row in cols.map { col in LandPoint(col: col, row: row) } }
            .map { point in cell(point, land: land(tableau, point)) }
    }

    public static func land(_ tableau: Tableau, _ point: LandPoint) -> LandCell? {
        tableau.landscape[safe: point.row + tableau.landscapeOffset]?[safe: point.col + LandPoint.colShift]
    }

    static func cell(_ point: LandPoint, land: LandCell?) -> EstateCell {
        let terrain = land?.terrain
        return EstateCell(point: point, land: land, terrain: terrain ?? wildTerrain(point), locked: terrain == nil)
    }

    /// The look of land that nobody bought: sea in the front, mountains at the back. This is not a rule.
    static func wildTerrain(_ point: LandPoint) -> Terrain {
        switch point.col {
        case ...(-2): .water
        case -1: .coast
        case 5: .hillside
        case 6...: point.row.isMultiple(of: 2) ? .mountain : .belowMountain
        default: .plains
        }
    }

    /// Where a card is in the landscape, for example the Cloister Office that the wisp visits.
    public static func find(_ code: String, in tableau: Tableau) -> LandPoint? {
        cells(tableau, margin: 0).first { $0.land?.erection == code }?.point
    }

    /// The Cloister Office of a player is "LR3", "LG3", "LB3" or "LW3".
    public static func cloisterOffice(_ tableau: Tableau) -> LandPoint? {
        find("L\(tableau.color)3", in: tableau)
    }
}
