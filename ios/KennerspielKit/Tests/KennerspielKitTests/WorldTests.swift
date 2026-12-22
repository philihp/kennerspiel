import Foundation
import Testing
@testable import KennerspielKit

@Suite("World: grid, camera and estate")
struct WorldTests {
    let iso = Iso()
    let red = decodeSnapshot(getGameFullFixture).state!.players![0]

    @Test func projectsAsTheTileStandardSays() {
        // More columns go to the upper left. More rows go to the upper right.
        #expect(iso.world(GridPoint(x: 0, y: 0)) == ScreenPoint(x: 0, y: 0))
        #expect(iso.world(GridPoint(x: 1, y: 0)) == ScreenPoint(x: -128, y: -64))
        #expect(iso.world(GridPoint(x: 0, y: 1)) == ScreenPoint(x: 128, y: -64))
        #expect(iso.world(GridPoint(x: 2, y: 1)) == ScreenPoint(x: -128, y: -192))
    }

    @Test func invertsTheProjection() {
        #expect(iso.grid(ScreenPoint(x: -128, y: -192)) == GridPoint(x: 2, y: 1))
        #expect(iso.grid(ScreenPoint(x: -120, y: -200)).cell == LandPoint(col: 2, row: 1))
    }

    @Test func putsTheAnchorOfTheTileCanvasOnTheCellCentre() {
        #expect(iso.canvasRect(LandPoint(col: 2, row: 1)) == ScreenRect(x: -256, y: -512, width: 256, height: 384))
        #expect(iso.diamond(LandPoint(col: 0, row: 0)) == [
            ScreenPoint(x: 0, y: -64), ScreenPoint(x: 128, y: 0), ScreenPoint(x: 0, y: 64), ScreenPoint(x: -128, y: 0),
        ])
    }

    @Test func convertsTheUAndVOfATile() {
        let cell = LandPoint(col: 2, row: 1)
        #expect(TileSpace.grid(u: 0.5, v: 0.5, in: cell) == cell.grid)
        let lane = TileSpace.grid(u: 0.5, v: 0.875, in: cell)
        #expect(lane == GridPoint(x: 2, y: 0.625))
        #expect(lane.cell == cell)
        #expect(TileSpace.local(lane).u == 0.5)
        #expect(TileSpace.local(lane).v == 0.875)
    }

    @Test func theCameraConvertsBetweenTheViewAndTheWorld() {
        let camera = Camera(centre: ScreenPoint(x: 0, y: 0), tileWidth: 128)
        let size = ScreenPoint(x: 800, y: 400)
        #expect(camera.scale(iso) == 0.5)
        #expect(camera.toView(ScreenPoint(x: 100, y: -50), viewSize: size, iso: iso) == ScreenPoint(x: 450, y: 175))
        #expect(camera.toWorld(ScreenPoint(x: 450, y: 175), viewSize: size, iso: iso) == ScreenPoint(x: 100, y: -50))
        #expect(camera.visible(viewSize: size, iso: iso) == ScreenRect(x: -800, y: -400, width: 1600, height: 800))
        #expect(camera.panned(by: ScreenPoint(x: 10, y: 20), iso: iso).centre == ScreenPoint(x: -20, y: -40))
    }

    @Test func theCameraHasTheZoomStepsOfTheStandard() {
        #expect(Camera(tileWidth: 100).snapped().tileWidth == 128)
        #expect(Camera(tileWidth: 70).snapped().tileWidth == 64)
        #expect(Camera(tileWidth: 128).nextStep().tileWidth == 256)
        #expect(Camera(tileWidth: 256).nextStep().tileWidth == 64)
        #expect(Camera(tileWidth: 128).zoomed(by: 10).tileWidth == 320)
        #expect(Camera(tileWidth: 128).zoomed(by: 0.1).tileWidth == 48)
    }

    @Test func showsOwnedLandAndOneLockedRowAboveAndBelow() {
        let cells = Estate.cells(red)
        #expect(cells.count == 9 * 4)
        #expect(Set(cells.map(\.point.row)) == [-1, 0, 1, 2])
        let forest = cells.first { $0.point == LandPoint(col: 2, row: 0) }
        #expect(forest?.land?.isForest == true)
        #expect(forest?.locked == false)
        #expect(cells.first { $0.point == LandPoint(col: -2, row: 0) }?.locked == true)
        #expect(cells.allSatisfy { $0.point.row == -1 || $0.point.row == 2 ? $0.locked : true })
        #expect(Estate.cells(red, margin: 0).count == 9 * 2)
    }

    @Test func lockedLandHasTheLookOfTheCharterMap() {
        let terrain = { (col: Int) in Estate.cells(self.red).first { $0.point == LandPoint(col: col, row: -1) }?.terrain }
        #expect(terrain(-2) == .water)
        #expect(terrain(-1) == .coast)
        #expect(terrain(2) == .plains)
        #expect(terrain(5) == .hillside)
    }

    @Test func findsTheCloisterOffice() {
        #expect(Estate.cloisterOffice(red) == LandPoint(col: 4, row: 1))
        #expect(Estate.find("LR1", in: red) == LandPoint(col: 4, row: 0))
    }
}

@Suite("Actors: the monk, the wisp and the cues")
struct ActorTests {
    let red = decodeSnapshot(getGameFullFixture).state!.players![0]

    @Test func standsOnTheLaneInFrontOfTheDoor() {
        #expect(Route.stand(at: LandPoint(col: 2, row: 1)) == GridPoint(x: 2, y: 0.625))
        #expect(Route.stand(at: LandPoint(col: 2, row: 1), doorU: 0.25) == GridPoint(x: 2.25, y: 0.625))
    }

    @Test func walksAlongTheLaneOfARow() {
        let path = Route.path(from: GridPoint(x: 0, y: -0.375), to: GridPoint(x: 3, y: -0.375))
        #expect(path == [GridPoint(x: 0, y: -0.375), GridPoint(x: 3, y: -0.375)])
    }

    @Test func crossesToADifferentRowBetweenTwoColumns() {
        let path = Route.path(from: GridPoint(x: 0, y: -0.375), to: GridPoint(x: 2, y: 0.625))
        #expect(path == [
            GridPoint(x: 0, y: -0.375), GridPoint(x: 2.5, y: -0.375), GridPoint(x: 2.5, y: 0.625), GridPoint(x: 2, y: 0.625),
        ])
    }

    @Test func movesAlongThePathWithTime() {
        let walk = Walk(path: Route.path(from: GridPoint(x: 0, y: -0.375), to: GridPoint(x: 2, y: 0.625)), startTime: 10, speed: 1)
        #expect(walk.duration == 4)
        #expect(walk.position(at: 9) == GridPoint(x: 0, y: -0.375))
        #expect(walk.position(at: 11) == GridPoint(x: 1, y: -0.375))
        #expect(walk.position(at: 13) == GridPoint(x: 2.5, y: 0.125))
        #expect(walk.position(at: 99) == GridPoint(x: 2, y: 0.625))
        #expect(walk.isWalking(at: 13) && !walk.isWalking(at: 14.5))
    }

    @Test func aNewWalkStartsWhereTheMonkIs() {
        let walk = Walk(path: [GridPoint(x: 0, y: -0.375), GridPoint(x: 4, y: -0.375)], startTime: 0, speed: 1)
        let turned = walk.walking(to: GridPoint(x: 1, y: 1.625), at: 2)
        #expect(turned.path.first == GridPoint(x: 2, y: -0.375))
        #expect(turned.destination == GridPoint(x: 1, y: 1.625))
    }

    @Test func looksToTheSideThatTheMonkWalksTo() {
        // More columns are to the left of the screen.
        let left = Walk(path: [GridPoint(x: 0, y: 0), GridPoint(x: 4, y: 0)], startTime: 0, speed: 1)
        let right = Walk(path: [GridPoint(x: 4, y: 0), GridPoint(x: 0, y: 0)], startTime: 0, speed: 1)
        #expect(left.facing(at: 1, iso: Iso()) == -1)
        #expect(right.facing(at: 1, iso: Iso()) == 1)
    }

    @Test func theWispHasTwoLightsOpposite() {
        let lights = Wisp.lights(around: GridPoint(x: 1, y: 1), at: 0)
        #expect(lights.count == 2)
        #expect(abs(lights[0].x + lights[1].x - 2 * 1.3) < 1e-9)
        #expect(abs(lights[0].y + lights[1].y - 2 * 1.3) < 1e-9)
    }

    @Test func choosesACueFromTheCommandText() {
        #expect(Choreography.cue(for: "FELL_TREES 1 0") == .fellTrees(at: LandPoint(col: 1, row: 0)))
        #expect(Choreography.cue(for: "CUT_PEAT 0 0 Jo") == .cutPeat(at: LandPoint(col: 0, row: 0)))
        #expect(Choreography.cue(for: "BUILD G07 3 1") == .build(card: "G07", at: LandPoint(col: 3, row: 1)))
        #expect(Choreography.cue(for: "SETTLE SR1 2 0 Wo") == .build(card: "SR1", at: LandPoint(col: 2, row: 0)))
        #expect(Choreography.cue(for: "USE LR2 #2026-11-11T10:00:00Z") == .use(card: "LR2"))
        #expect(Choreography.cue(for: "WORK_CONTRACT G12 Pn") == .writeLetter)
        #expect(Choreography.cue(for: "BUY_DISTRICT 2 HILLS") == .buyLand)
        #expect(Choreography.cue(for: "COMMIT") == Cue.none)
    }

    @Test func findsWhatChangedInTheLand() {
        let felled = getGameFullFixture.replacingOccurrences(of: #"["P","LFO"],["P","LR2"]"#, with: #"["P"],["P","LR2","PRIR"]"#)
        let changes = EstateDiff.changes(from: red, to: decodeSnapshot(felled).state!.players![0])
        #expect(changes == [LandPoint(col: 1, row: 1): [.treesFelled]])
        let built = getGameFullFixture.replacingOccurrences(of: #"["P"],["H","LR1"]"#, with: #"["P","G07"],["H","LR1"]"#)
        #expect(EstateDiff.changes(from: red, to: decodeSnapshot(built).state!.players![0]) == [LandPoint(col: 3, row: 0): [.built("G07")]])
    }

    @Test func findsLandThatAPermitOpened() {
        // The player bought a district below the heartland: a new row at the start of the landscape.
        let bought = getGameFullFixture.replacingOccurrences(
            of: #""color":"R","landscape":[["#, with: #""color":"R","landscape":[[[],[],["P","LFO"],["P"],["P"],["P"],["H"],[],[]],["#
        ).replacingOccurrences(of: #"{"landscapeOffset":0,"wonders":0,"peat":3"#, with: #"{"landscapeOffset":1,"wonders":0,"peat":3"#)
        let changes = EstateDiff.changes(from: red, to: decodeSnapshot(bought).state!.players![0])
        #expect(Set(changes.keys) == Set((0 ... 4).map { LandPoint(col: $0, row: -1) }))
        #expect(changes[LandPoint(col: 2, row: -1)] == [.opened])
    }

    @Test func anEffectRunsForItsDuration() {
        let effect = SceneEffect(point: LandPoint(col: 0, row: 0), kind: .treeFalls, start: 0)
        #expect(effect.progress(at: -1) == nil)
        #expect(effect.progress(at: 0.8) == 0.5)
        #expect(effect.progress(at: 2) == nil)
        #expect(effect.isOver(at: 2) && !effect.isOver(at: 1))
    }
}
