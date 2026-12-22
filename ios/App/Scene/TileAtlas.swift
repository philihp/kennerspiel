import KennerspielKit
import SwiftUI

/// One shape of a tile, ready for the canvas.
struct DrawnShape {
    let path: Path
    let fill: Color?
    let stroke: Color?
    let style: StrokeStyle
}

/// The art of one tile layer, ready for the canvas. It is vector data: the canvas draws the paths at each zoom.
struct DrawnArt {
    let shapes: [DrawnShape]

    func draw(in context: GraphicsContext) {
        shapes.forEach { shape in
            if let fill = shape.fill { context.fill(shape.path, with: .color(fill)) }
            if let stroke = shape.stroke { context.stroke(shape.path, with: .color(stroke), style: shape.style) }
        }
    }
}

/// The tiles of the app. It reads `Tiles/tileset.json` and the SVG files of the bundle when the town needs them,
/// and keeps the paths. The files are the tile standard of the project: final tiles and placeholders together.
@MainActor
final class TileAtlas {
    let tileset: Tileset
    let iso: Iso
    private let folder: URL
    private var parsed: [String: VectorArt] = [:]
    private var missing: Set<String> = []
    private var drawn: [Key: DrawnArt] = [:]

    private struct Key: Hashable {
        let file: String
        let inked: Bool
        let seat: Seat?
    }

    init?(folder: URL) {
        guard let data = try? Data(contentsOf: folder.appendingPathComponent("tileset.json")),
              let tileset = try? JSONDecoder().decode(Tileset.self, from: data)
        else { return nil }
        self.folder = folder
        self.tileset = tileset
        iso = tileset.standard.iso
    }

    /// The tile folder of the app bundle.
    static func bundled() -> TileAtlas? {
        Bundle.main.url(forResource: "Tiles", withExtension: nil).flatMap(TileAtlas.init(folder:))
    }

    /// The art of a tile layer for a width of a tile on the screen. If the level of detail for that width has no
    /// file, the nearest level that has a file is used.
    func art(_ id: String, _ layer: TileLayer, tileWidth: Double, inked: Bool = false, seat: Seat? = nil) -> DrawnArt? {
        guard let wanted = tileset.level(forTileWidth: tileWidth) else { return nil }
        let levels = tileset.standard.lods.sorted { abs($0.lod - wanted.lod) < abs($1.lod - wanted.lod) }
        guard let file = levels.map({ tileset.file(id, layer, $0) }).first(where: { vector($0) != nil }),
              let art = vector(file)
        else { return nil }
        let key = Key(file: file, inked: inked, seat: seat)
        if let known = drawn[key] { return known }
        let made = Self.render(art, inked: inked, seat: seat)
        drawn[key] = made
        return made
    }

    private func vector(_ file: String) -> VectorArt? {
        if let known = parsed[file] { return known }
        if missing.contains(file) { return nil }
        guard let data = try? Data(contentsOf: folder.appendingPathComponent(file)), let art = SVGParser.parse(data) else {
            missing.insert(file)
            return nil
        }
        parsed[file] = art
        return art
    }

    static func render(_ art: VectorArt, inked: Bool, seat: Seat?) -> DrawnArt {
        let rgb = { (paint: Paint) -> RGB in
            switch paint {
            case let .color(value): value
            case .tint: Charter.seatRGB(seat)
            }
        }
        return DrawnArt(shapes: art.shapes.map { shape in
            DrawnShape(
                path: path(shape.elements),
                fill: shape.fill.map { paint in
                    Color(inked ? InkMap.filtered(rgb(paint)) : rgb(paint)).opacity(shape.fillOpacity)
                },
                stroke: shape.stroke.map { stroke in
                    Color(inked ? InkMap.line(rgb(stroke.paint)) : rgb(stroke.paint)).opacity(stroke.opacity)
                },
                style: shape.stroke.map { stroke in
                    StrokeStyle(lineWidth: stroke.width, lineCap: cap(stroke.cap), lineJoin: join(stroke.join))
                } ?? StrokeStyle()
            )
        })
    }

    static func path(_ elements: [PathElement]) -> Path {
        Path { path in
            elements.forEach { element in
                switch element {
                case let .move(point): path.move(to: point.cg)
                case let .line(point): path.addLine(to: point.cg)
                case let .quad(control, to): path.addQuadCurve(to: to.cg, control: control.cg)
                case let .cubic(control1, control2, to): path.addCurve(to: to.cg, control1: control1.cg, control2: control2.cg)
                case .close: path.closeSubpath()
                }
            }
        }
    }

    static func cap(_ cap: LineCap) -> CGLineCap {
        switch cap {
        case .butt: .butt
        case .round: .round
        case .square: .square
        }
    }

    static func join(_ join: LineJoin) -> CGLineJoin {
        switch join {
        case .miter: .miter
        case .round: .round
        case .bevel: .bevel
        }
    }
}
