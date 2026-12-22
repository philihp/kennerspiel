import Foundation
import Testing
@testable import KennerspielKit

func near(_ a: Double, _ b: Double) -> Bool { abs(a - b) < 1e-9 }
func near(_ a: ScreenPoint, _ b: ScreenPoint) -> Bool { near(a.x, b.x) && near(a.y, b.y) }

@Suite("Tiles: the manifest")
struct TilesetTests {
    let tileset = AppFiles.tileset

    @Test func readsTheNumbersOfTheStandard() {
        #expect(tileset.version == 1)
        #expect(tileset.standard.iso == Iso())
        #expect(tileset.standard.lods.map(\.dir) == ["svg/lod0", "svg/lod1", "svg/lod2"])
    }

    @Test func choosesOneLevelOfDetailForAZoom() {
        let level = { (width: Double) in self.tileset.level(forTileWidth: width)?.lod }
        #expect(level(48) == 0)
        #expect(level(64) == 1)
        #expect(level(128) == 1)
        #expect(level(160) == 2)
        #expect(level(256) == 2)
    }

    @Test func findsTheTileOfAnEngineCode() {
        #expect(tileset.tile(for: "LR1")?.id == "L1")
        #expect(tileset.tile(for: "LB3")?.name == "Cloister Office")
        #expect(tileset.tile(for: Terrain.plains)?.id == "plains")
        #expect(tileset.tile(for: Terrain.belowMountain)?.id == "below-mountain")
        #expect(tileset.tile(for: "F29")?.id == "G22")
        #expect(tileset.tile(for: "X99") == nil)
        #expect(tileset.codes.values.filter { self.tileset.entry($0) == nil } == [])
    }

    @Test func givesThePathOfATileFile() throws {
        let level = try #require(tileset.level(forTileWidth: 128))
        #expect(tileset.file("L1", .object, level) == "svg/lod1/L1-object.svg")
    }

    @Test func readsTheSeatFromTheCodeOfACard() {
        #expect(Tileset.seat(inCode: "LR1") == .red)
        #expect(Tileset.seat(inCode: "SB4") == .blue)
        #expect(Tileset.seat(inCode: "G01") == nil)
        #expect(Tileset.seat(inCode: "LFO") == nil)
    }

    @Test func knowsTheDoorAndTheFootprintOfATile() throws {
        let office = try #require(tileset.tile(for: "LR3"))
        #expect(tileset.tile(for: "LR2")?.doorU == 0.4)
        #expect(tileset.entry("lane")?.doorU == 0.5)
        #expect(office.isInFront(u: 0.5, v: 0.875))
        #expect(!office.isInFront(u: 0.5, v: 0.5))
        #expect(tileset.entry("lane")?.isInFront(u: 0.5, v: 0.5) == true)
        #expect(tileset.entry("lane")?.has(.object) == false)
    }

    @Test func hasATileForEachCardOfTheDemoTown() throws {
        let town = try JSONDecoder().decode(GameSnapshot.self, from: Data(contentsOf: AppFiles.showcase))
        let tableau = try #require(town.myTableau)
        let codes = Estate.cells(tableau, margin: 0).compactMap(\.land?.erection)
        #expect(codes.count > 20)
        #expect(codes.filter { self.tileset.tile(for: $0) == nil } == [])
    }
}

@Suite("Tiles: the files of the app")
struct TileFileTests {
    let tileset = AppFiles.tileset

    func exists(_ name: String) -> Bool {
        FileManager.default.fileExists(atPath: AppFiles.tiles.appendingPathComponent(name).path)
    }

    func files(of tile: Tileset.Entry, _ level: Tileset.Level) -> [String] {
        TileLayer.allCases.filter(tile.has).map { tileset.file(tile.id, $0, level) }.filter(exists)
    }

    @Test func eachTileHasArtAtEachLevelOfDetail() {
        let bare = tileset.standard.lods.flatMap { level in
            tileset.tiles.filter { files(of: $0, level).isEmpty }.map { "\($0.id) lod\(level.lod)" }
        }
        #expect(bare == [])
    }

    @Test func theParserReadsEachTileFile() {
        let names = tileset.standard.lods.flatMap { level in tileset.tiles.flatMap { files(of: $0, level) } }
        let bad = names.filter { name in
            let data = try? Data(contentsOf: AppFiles.tiles.appendingPathComponent(name))
            let art = data.flatMap { SVGParser.parse($0) }
            return art?.width != 256 || art?.height != 384 || art?.shapes.isEmpty != false
        }
        #expect(names.count > 400)
        #expect(bad == [])
    }

    @Test func theArtStaysInTheCanvasOfATile() throws {
        let level = try #require(tileset.level(forTileWidth: 128))
        let outside = tileset.tiles.flatMap { files(of: $0, level) }.filter { name in
            let data = try? Data(contentsOf: AppFiles.tiles.appendingPathComponent(name))
            let bounds = data.flatMap { SVGParser.parse($0) }?.bounds
            return bounds.map { $0.x < -64 || $0.y < -64 || $0.x + $0.width > 320 || $0.y + $0.height > 448 } ?? true
        }
        #expect(outside == [])
    }

    @Test func theLaneIsOnTheWalkStrip() throws {
        let data = try Data(contentsOf: AppFiles.tiles.appendingPathComponent("svg/lod1/lane-ground.svg"))
        let art = try #require(SVGParser.parse(data))
        let bounds = try #require(art.bounds)
        // The far corner of the ground diamond is at y = 256 and the near corner is at y = 384.
        #expect(bounds.y > 300)
        #expect(bounds.y + bounds.height < 392)
        #expect(art.shapes.first?.stroke.map { near($0.width, 0.1406 * 12.8) } == true)
    }
}

@Suite("Tiles: SVG reader")
struct VectorTests {
    func point(_ x: Double, _ y: Double) -> ScreenPoint { ScreenPoint(x: x, y: y) }

    @Test func readsAListOfNumbers() {
        #expect(NumberList.parse("1,2 3-4 .5e1") == [1, 2, 3, -4, 5])
        #expect(NumberList.parse("") == [])
    }

    @Test func readsAbsoluteLines() {
        #expect(PathData.parse("M10 20L30 40H50V60Z") == [
            .move(point(10, 20)), .line(point(30, 40)), .line(point(50, 40)), .line(point(50, 60)), .close,
        ])
        #expect(PathData.parse("M0 0 10 0 10 10") == [.move(point(0, 0)), .line(point(10, 0)), .line(point(10, 10))])
    }

    @Test func readsRelativeLines() {
        // After Z, the current point is the start of the subpath.
        #expect(PathData.parse("m10 10l5 0h5v5z m1 1") == [
            .move(point(10, 10)), .line(point(15, 10)), .line(point(20, 10)), .line(point(20, 15)), .close,
            .move(point(11, 11)),
        ])
    }

    @Test func readsCurves() {
        #expect(PathData.parse("M0 0C1 2 3 4 5 6S9 10 11 12") == [
            .move(point(0, 0)),
            .cubic(control1: point(1, 2), control2: point(3, 4), to: point(5, 6)),
            .cubic(control1: point(7, 8), control2: point(9, 10), to: point(11, 12)),
        ])
        #expect(PathData.parse("M0 0Q5 10 10 0T20 0") == [
            .move(point(0, 0)),
            .quad(control: point(5, 10), to: point(10, 0)),
            .quad(control: point(15, -10), to: point(20, 0)),
        ])
        #expect(PathData.parse("M10 10q5 10 10 0t10 0") == [
            .move(point(10, 10)),
            .quad(control: point(15, 20), to: point(20, 10)),
            .quad(control: point(25, 0), to: point(30, 10)),
        ])
    }

    @Test func makesCurvesFromAnArc() throws {
        // A half circle from the left to the right, clockwise on the screen: it goes through the top.
        let arcs = [PathData.parse("M0 0A10 10 0 0 1 20 0"), PathData.parse("M0 0a10 10 0 0120 0")]
        #expect(arcs[0] == arcs[1])
        #expect(arcs[0].count == 3)
        guard case let .cubic(_, _, middle) = arcs[0][1], case let .cubic(_, _, end) = arcs[0][2] else {
            Issue.record("An arc must become cubic curves.")
            return
        }
        #expect(near(middle, point(10, -10)))
        #expect(end == point(20, 0))
        #expect(PathData.parse("M0 0A0 5 0 0 1 20 0") == [.move(point(0, 0)), .line(point(20, 0))])
    }

    @Test func readsTransforms() {
        #expect(near(Affine.parse("translate(10,20) rotate(90)").apply(point(1, 0)), point(10, 21)))
        #expect(near(Affine.parse("matrix(12.8 6.4 -12.8 6.4 128 256)").apply(point(5, 5)), point(128, 320)))
        #expect(near(Affine.parse("rotate(180 5 5)").apply(point(0, 0)), point(10, 10)))
        #expect(Affine.parse("scale(2)").lineScale == 2)
        #expect(Affine.parse("skewX(3)") == .identity)
    }

    @Test func readsColours() {
        #expect(RGB(css: "#fa0") == RGB(hex: 0xFFAA00))
        #expect(RGB(css: "#F4E8C8") == RGB(hex: 0xF4E8C8))
        #expect(RGB(css: "red") == nil)
    }

    @Test func readsTheShapesOfTheSubsetAndIgnoresTheRest() throws {
        let svg = """
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 384">
          <metadata><rect width="5" height="5"/></metadata>
          <g fill="#ff0000" stroke="currentColor" stroke-width="2" opacity="0.5">
            <rect x="1" y="2" width="3" height="4"/>
            <polygon points="0,0 10,0 10,10" fill="none"/>
          </g>
          <text>not in the subset</text>
          <circle cx="5" cy="5" r="2" fill="currentColor"/>
        </svg>
        """
        let art = try #require(SVGParser.parse(svg))
        #expect(art.width == 256 && art.height == 384)
        #expect(art.shapes.count == 3)
        #expect(art.shapes[0] == VectorShape(
            elements: [.move(point(1, 2)), .line(point(4, 2)), .line(point(4, 6)), .line(point(1, 6)), .close],
            fill: .color(RGB(hex: 0xFF0000)), fillOpacity: 0.5,
            stroke: VectorStroke(paint: .tint, width: 2, opacity: 0.5)
        ))
        #expect(art.shapes[1].fill == nil)
        #expect(art.shapes[1].elements == [.move(point(0, 0)), .line(point(10, 0)), .line(point(10, 10)), .close])
        #expect(art.shapes[2].fill == .tint)
        #expect(art.shapes[2].stroke == nil)
        #expect(art.shapes[2].elements.count == 6)
        #expect(art.bounds == ScreenRect(x: 0, y: 0, width: 10, height: 10))
    }

    @Test func appliesTheTransformsOfTheGroups() throws {
        let svg = """
        <svg viewBox="0 0 10 10"><g transform="translate(10 20)"><g transform="scale(2)">
        <line x1="0" y1="0" x2="1" y2="1" stroke="#000000" stroke-width="1.5" stroke-linecap="round"/>
        </g></g></svg>
        """
        let shape = try #require(SVGParser.parse(svg)?.shapes.first)
        #expect(shape.elements == [.move(point(10, 20)), .line(point(12, 22))])
        #expect(shape.stroke == VectorStroke(paint: .color(.black), width: 3, cap: .round))
    }

    @Test func refusesTextThatIsNotSVG() {
        #expect(SVGParser.parse("not a drawing") == nil)
        #expect(SVGParser.parse("<html><body/></html>") == nil)
    }

    @Test func theInkMapMakesDarkInkAndLightParchment() {
        let (dark, light) = (InkMap.filtered(.black), InkMap.filtered(RGB(hex: 0xFFFFFF)))
        #expect(dark.luminance < light.luminance)
        #expect(near(light.luminance, InkMap.parchment.luminance))
        #expect(InkMap.line(.black) == InkMap.ink)
        // The filter does not keep the hue: red and green of the same luminance give the same colour.
        #expect(InkMap.filtered(RGB(red: 0.587, green: 0, blue: 0)) == InkMap.filtered(RGB(red: 0, green: 0.299, blue: 0)))
    }
}
