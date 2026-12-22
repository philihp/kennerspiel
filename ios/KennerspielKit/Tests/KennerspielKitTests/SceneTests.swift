import Foundation
import Testing
@testable import KennerspielKit

@Suite("Scene: what to draw, and in which order")
struct SceneTests {
    let tileset = AppFiles.tileset
    let iso = Iso()
    let players = decodeSnapshot(getGameFullFixture).state!.players!

    var plan: ScenePlan { ScenePlanner.plan(Estate.cells(players[0]), tileset: tileset) }

    /// The rectangle of a monk that stands at a grid point, in the world.
    func body(at point: GridPoint) -> ScreenRect {
        let feet = iso.world(point)
        return ScreenRect(x: feet.x - 20, y: feet.y - 60, width: 40, height: 64)
    }

    @Test func drawsTheFarCellsFirst() {
        #expect(ScenePlanner.isFarther(LandPoint(col: 1, row: 1), LandPoint(col: 0, row: 0)))
        #expect(!ScenePlanner.isFarther(LandPoint(col: 0, row: 0), LandPoint(col: 1, row: 1)))
        #expect(ScenePlanner.isFarther(LandPoint(col: 1, row: 0), LandPoint(col: 0, row: 1)))
        #expect(plan.grounds.first?.point == LandPoint(col: 6, row: 2))
        #expect(plan.grounds.last?.point == LandPoint(col: -2, row: -1))
    }

    @Test func hasTheGroundOfAllCells() {
        let ground = { (col: Int, row: Int) in self.plan.grounds.first { $0.point == LandPoint(col: col, row: row) } }
        #expect(plan.grounds.count == 36)
        #expect(plan.grounds.allSatisfy { $0.layer == .ground })
        #expect(ground(2, 0) == Sprite(tile: "plains", layer: .ground, point: LandPoint(col: 2, row: 0)))
        #expect(ground(4, 0)?.tile == "hillside")
        // Land that the player did not buy is an ink map.
        #expect(ground(-2, 0) == Sprite(tile: "water", layer: .ground, point: LandPoint(col: -2, row: 0), inked: true))
        #expect(ground(2, -1)?.inked == true)
    }

    @Test func putsTheLaneAndTheGroundOfTheErectionsOnTheTerrain() {
        let office = LandPoint(col: 4, row: 1)
        #expect(plan.overlays.filter { $0.tile == Tileset.lane }.count == 10)
        #expect(plan.overlays.filter { $0.point == office } == [
            Sprite(tile: "lane", layer: .ground, point: office), Sprite(tile: "L3", layer: .ground, point: office),
        ])
        #expect(plan.overlays.allSatisfy { !$0.inked && $0.layer == .ground })
    }

    @Test func putsTheTallArtOnTheStageFromTheBackToTheFront() {
        let objects = plan.objects
        let index = { (col: Int, row: Int) in objects.firstIndex { $0.point == LandPoint(col: col, row: row) } ?? -1 }
        #expect(objects.allSatisfy { $0.layer == .object })
        #expect(objects.first { $0.point == LandPoint(col: 4, row: 1) }?.tile == "L3")
        #expect(objects.first { $0.point == LandPoint(col: 2, row: 0) }?.tile == "LFO")
        // A cell with no erection shows the decor of its terrain.
        #expect(objects.first { $0.point == LandPoint(col: 3, row: 0) }?.tile == "plains")
        #expect(index(4, 1) >= 0 && index(4, 1) < index(4, 0))
        #expect(index(4, 0) < index(3, 0))
        // Two cells at the same distance: the cell with the larger column is first.
        #expect(index(2, 0) < index(1, 1))
    }

    @Test func putsTheClergyOnTheStageAfterTheirBuilding() throws {
        let stage = ScenePlanner.plan(Estate.cells(players[1]), tileset: tileset).stage
        let farmyard = LandPoint(col: 2, row: 1)
        let figure = Figure(at: TileSpace.grid(u: 0.4 + 0.08, v: 0.8, in: farmyard), seat: .blue, prior: false)
        let index = try #require(stage.firstIndex(of: .figure(figure)))
        #expect(stage[index - 1] == .sprite(Sprite(tile: "L2", layer: .object, point: farmyard)))
        #expect(Figure(code: "PRIR", at: farmyard.grid) == Figure(at: farmyard.grid, seat: .red, prior: true))
    }

    @Test func findsTheArtInFrontOfAMonkOnTheLane() {
        // The monk stands on the lane of a forest cell. The forest of this cell is behind the monk.
        let monk = Route.stand(at: LandPoint(col: 2, row: 0))
        let covers = ScenePlanner.occluders(of: monk, bounds: body(at: monk), in: plan, tileset: tileset, iso: iso)
        #expect(Set(covers.map(\.point)) == [LandPoint(col: 2, row: -1), LandPoint(col: 1, row: -1)])
    }

    @Test func aBuildingCoversAMonkThatIsBehindIt() {
        let office = LandPoint(col: 4, row: 1)
        let monk = TileSpace.grid(u: 0.5, v: 0.3, in: office)
        let covers = ScenePlanner.occluders(of: monk, bounds: body(at: monk), in: plan, tileset: tileset, iso: iso)
        #expect(covers.contains(Sprite(tile: "L3", layer: .object, point: office)))
    }

    @Test func aTapOnTheTallArtOfABuildingChoosesItsCell() {
        // This point is on the roof of the Cloister Office. The ground below it is a different cell.
        let roof = ScreenPoint(x: -384, y: -400)
        #expect(iso.grid(roof).cell == LandPoint(col: 5, row: 2))
        #expect(ScenePlanner.pick(roof, in: plan, tileset: tileset, iso: iso) == LandPoint(col: 4, row: 1))
    }

    @Test func aTapOnOpenGroundChoosesTheCellBelow() {
        let field = iso.world(LandPoint(col: 3, row: 0).grid)
        #expect(ScenePlanner.pick(field, in: plan, tileset: tileset, iso: iso) == LandPoint(col: 3, row: 0))
    }

    @Test func anEstateWithNoTilesetHasNoPlan() {
        #expect(ScenePlan.empty.objects == [])
    }
}
