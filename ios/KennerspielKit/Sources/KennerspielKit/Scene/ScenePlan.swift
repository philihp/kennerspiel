import Foundation

/// One layer of one tile at a cell.
public struct Sprite: Equatable, Sendable {
    public let tile: String
    public let layer: TileLayer
    public let point: LandPoint
    /// Locked land is an ink map: the app draws the same art through the ink filter.
    public let inked: Bool

    public init(tile: String, layer: TileLayer, point: LandPoint, inked: Bool = false) {
        self.tile = tile
        self.layer = layer
        self.point = point
        self.inked = inked
    }
}

/// A member of the clergy that the engine put on a building.
public struct Figure: Equatable, Sendable {
    public let at: GridPoint
    public let seat: Seat?
    public let prior: Bool

    public init(at: GridPoint, seat: Seat?, prior: Bool) {
        self.at = at
        self.seat = seat
        self.prior = prior
    }

    /// The seat of a clergy code is its last letter: "LB1R" and "PRIR" are red.
    public init(code: String, at: GridPoint) {
        self.init(at: at, seat: code.last.flatMap { Seat(engine: String($0)) }, prior: code.hasPrefix("PRI"))
    }
}

public enum StageItem: Equatable, Sendable {
    case sprite(Sprite)
    case figure(Figure)
}

/// What to draw for an estate, in the draw order of the tile standard:
/// 1. the terrain ground of all cells, 2. the lane and the ground of the erections,
/// 3. the tall art and the people together, from the back to the front.
public struct ScenePlan: Equatable, Sendable {
    public let grounds: [Sprite]
    public let overlays: [Sprite]
    public let stage: [StageItem]

    public static let empty = ScenePlan(grounds: [], overlays: [], stage: [])

    public var objects: [Sprite] {
        stage.compactMap { item in
            if case let .sprite(sprite) = item { return sprite }
            return nil
        }
    }
}

public enum ScenePlanner {
    /// Cells with the larger `col + row` are farther from the viewer. Draw them first.
    public static func isFarther(_ a: LandPoint, _ b: LandPoint) -> Bool {
        let (da, db) = (a.col + a.row, b.col + b.row)
        return da == db ? a.col > b.col : da > db
    }

    public static func plan(_ cells: [EstateCell], tileset: Tileset) -> ScenePlan {
        let ordered = cells.sorted { isFarther($0.point, $1.point) }
        return ScenePlan(
            grounds: ordered.compactMap { cell in
                tileset.tile(for: cell.terrain).map {
                    Sprite(tile: $0.id, layer: .ground, point: cell.point, inked: cell.locked)
                }
            },
            overlays: ordered.flatMap { overlays($0, tileset: tileset) },
            stage: ordered.flatMap { stage($0, tileset: tileset) }
        )
    }

    /// The tile of what stands on a cell: the erection, or the decor of the terrain.
    public static func erection(_ cell: EstateCell, tileset: Tileset) -> Tileset.Entry? {
        cell.land?.erection.flatMap(tileset.tile(for:))
    }

    static func overlays(_ cell: EstateCell, tileset: Tileset) -> [Sprite] {
        let lane = !cell.locked && Estate.districtCols.contains(cell.point.col) && tileset.entry(Tileset.lane) != nil
            ? [Sprite(tile: Tileset.lane, layer: .ground, point: cell.point)]
            : []
        let ground = erection(cell, tileset: tileset)
            .flatMap { $0.has(.ground) ? Sprite(tile: $0.id, layer: .ground, point: cell.point) : nil }
        return lane + (ground.map { [$0] } ?? [])
    }

    static func stage(_ cell: EstateCell, tileset: Tileset) -> [StageItem] {
        let standing = erection(cell, tileset: tileset) ?? tileset.tile(for: cell.terrain)
        let object = standing
            .flatMap { $0.has(.object) ? Sprite(tile: $0.id, layer: .object, point: cell.point, inked: cell.locked) : nil }
        let figure = cell.land?.clergy.map { code in
            Figure(code: code, at: TileSpace.grid(u: (standing?.doorU ?? 0.5) + 0.08, v: 0.8, in: cell.point))
        }
        return (object.map { [StageItem.sprite($0)] } ?? []) + (figure.map { [StageItem.figure($0)] } ?? [])
    }

    /// The tall art that covers an actor: the objects that the standard draws after the actor,
    /// and that are near the actor on the screen. `bounds` is the rectangle of the actor in the world.
    public static func occluders(
        of actor: GridPoint, bounds: ScreenRect, in plan: ScenePlan, tileset: Tileset, iso: Iso
    ) -> [Sprite] {
        let cell = actor.cell
        let local = TileSpace.local(actor)
        return plan.objects.filter { sprite in
            let after = sprite.point == cell
                ? !(tileset.entry(sprite.tile)?.isInFront(u: local.u, v: local.v) ?? true)
                : isFarther(cell, sprite.point)
            return after && iso.canvasRect(sprite.point).intersects(bounds)
        }
    }

    /// The cell that a tap chooses. A tap on the tall art of a building chooses the cell of the building,
    /// and not the land behind it. Other taps choose the cell of the ground below the tap.
    public static func pick(_ world: ScreenPoint, in plan: ScenePlan, tileset: Tileset, iso: Iso) -> LandPoint {
        let tall = plan.objects.reversed().first { sprite in
            guard let entry = tileset.entry(sprite.tile), entry.kind != "terrain", let height = entry.height else { return false }
            let centre = iso.world(sprite.point.grid)
            let top = centre.y - height * iso.rise * 0.85
            return abs(world.x - centre.x) < iso.tileWidth * 0.36 && world.y > top && world.y < centre.y + iso.tileHeight * 0.25
        }
        return tall?.point ?? iso.grid(world).cell
    }
}
