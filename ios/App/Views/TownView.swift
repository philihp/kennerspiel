import KennerspielKit
import SwiftUI

/// The isometric town in the Charter map look. It draws from the server state and from presentation state:
/// the walk of the monk, the wisp, and the effects. A camera follows the monk; a drag moves the camera.
struct TownView: View {
    let model: GameModel

    @State private var drag: CGSize = .zero
    @State private var pan: CGSize = .zero
    private let iso = Iso()

    var body: some View {
        TimelineView(.animation) { timeline in
            let time = timeline.date.timeIntervalSinceReferenceDate
            Canvas { context, size in
                context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Charter.backdrop))
                context.translateBy(x: size.width / 2 + offset.width - camera(time).x, y: size.height / 2 + offset.height - camera(time).y)
                drawLand(&context)
                drawPeople(&context, time: time)
                drawEffects(&context, time: time)
                drawWisp(&context, time: time)
            }
        }
        .gesture(
            DragGesture(minimumDistance: 8)
                .onChanged { drag = $0.translation }
                .onEnded { value in
                    pan.width += value.translation.width
                    pan.height += value.translation.height
                    drag = .zero
                }
        )
        .simultaneousGesture(
            SpatialTapGesture().onEnded { value in tap(value.location) }
        )
        .background(GeometryReader { proxy in Color.clear.preference(key: SizeKey.self, value: proxy.size) })
        .onPreferenceChange(SizeKey.self) { viewSize = $0 }
    }

    @State private var viewSize: CGSize = .zero

    private var offset: CGSize { CGSize(width: pan.width + drag.width, height: pan.height + drag.height) }

    /// The camera looks at the monk.
    private func camera(_ time: Double) -> CGPoint {
        iso.screen(model.walk.position(at: time)).cg
    }

    private func tap(_ location: CGPoint) {
        let time = GameModel.now
        let center = camera(time)
        let world = ScreenPoint(
            x: location.x - viewSize.width / 2 - offset.width + center.x,
            y: location.y - viewSize.height / 2 - offset.height + center.y
        )
        let point = iso.grid(world).nearest
        guard model.cells.contains(where: { $0.point == point }) else { return }
        pan = .zero
        Task { await model.tapped(point) }
    }

    // MARK: land

    private func diamond(_ point: LandPoint, inset: Double = 1) -> Path {
        let center = iso.screen(point.grid).cg
        return Path { path in
            let corners = iso.diamond(point).map { corner in
                CGPoint(x: center.x + (corner.x - center.x) * inset, y: center.y + (corner.y - center.y) * inset)
            }
            path.addLines(corners)
            path.closeSubpath()
        }
    }

    private func drawLand(_ context: inout GraphicsContext) {
        let places = model.places
        let cards = model.cards
        model.cells.forEach { cell in
            let center = iso.screen(cell.point.grid).cg
            let tile = diamond(cell.point)
            // the side of the land, so that it stands on the ground
            var side = Path()
            side.addLines([
                CGPoint(x: center.x - iso.tileWidth / 2, y: center.y),
                CGPoint(x: center.x, y: center.y + iso.tileHeight / 2),
                CGPoint(x: center.x + iso.tileWidth / 2, y: center.y),
                CGPoint(x: center.x + iso.tileWidth / 2, y: center.y + 8),
                CGPoint(x: center.x, y: center.y + iso.tileHeight / 2 + 8),
                CGPoint(x: center.x - iso.tileWidth / 2, y: center.y + 8),
            ])
            side.closeSubpath()
            if cell.locked {
                context.fill(side, with: .color(Charter.parchment.opacity(0.7)))
                context.fill(tile, with: .color(Charter.parchment))
                drawHatching(&context, cell.point)
                context.stroke(tile, with: .color(Charter.ink.opacity(0.55)), style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
            } else {
                context.fill(side, with: .color(Charter.side(cell.terrain)))
                context.fill(tile, with: .color(Charter.fill(cell.terrain)))
                context.stroke(tile, with: .color(Charter.ink.opacity(0.25)), lineWidth: 0.8)
            }
            if places[cell.point] != nil || cell.tile?.erection.map { cards.contains($0) } == true {
                context.stroke(diamond(cell.point, inset: 0.88), with: .color(Charter.accent), lineWidth: 3)
            }
            drawErection(&context, cell)
        }
    }

    /// The ink map: lines across land that the player has not opened.
    private func drawHatching(_ context: inout GraphicsContext, _ point: LandPoint) {
        var inner = context
        inner.clip(to: diamond(point))
        let center = iso.screen(point.grid).cg
        var lines = Path()
        stride(from: -iso.tileWidth, through: iso.tileWidth, by: 9).forEach { dx in
            lines.move(to: CGPoint(x: center.x + dx, y: center.y - iso.tileHeight))
            lines.addLine(to: CGPoint(x: center.x + dx + iso.tileHeight, y: center.y + iso.tileHeight))
        }
        inner.stroke(lines, with: .color(Charter.ink.opacity(0.22)), lineWidth: 0.8)
    }

    private func drawErection(_ context: inout GraphicsContext, _ cell: TownCell) {
        guard let tile = cell.tile else { return }
        let center = iso.screen(cell.point.grid).cg
        if tile.isForest { return drawTrees(&context, at: center, fall: nil) }
        if tile.isMoor { return drawMoor(&context, at: center) }
        if let code = tile.structure { drawBuilding(&context, code: code, at: center, rise: 1) }
    }

    private func drawTrees(_ context: inout GraphicsContext, at center: CGPoint, fall: Double?) {
        let spots = [CGPoint(x: -18, y: -2), CGPoint(x: 12, y: -8), CGPoint(x: 2, y: 8)]
        spots.forEach { spot in
            var tree = context
            let base = CGPoint(x: center.x + spot.x, y: center.y + spot.y)
            tree.translateBy(x: base.x, y: base.y)
            if let fall { tree.rotate(by: .degrees(85 * fall * fall)) }
            tree.opacity = fall.map { 1 - max(0, $0 - 0.7) / 0.3 } ?? 1
            tree.fill(Path(CGRect(x: -2, y: -8, width: 4, height: 8)), with: .color(Color(hex: 0x6B4A33)))
            var crown = Path()
            crown.addLines([CGPoint(x: 0, y: -34), CGPoint(x: 11, y: -6), CGPoint(x: -11, y: -6)])
            crown.closeSubpath()
            tree.fill(crown, with: .color(Color(hex: 0x4E7A3A)))
            tree.stroke(crown, with: .color(Charter.ink.opacity(0.5)), lineWidth: 0.8)
        }
    }

    private func drawMoor(_ context: inout GraphicsContext, at center: CGPoint) {
        [CGPoint(x: -14, y: -2), CGPoint(x: 10, y: 4), CGPoint(x: 0, y: -10)].forEach { spot in
            let rect = CGRect(x: center.x + spot.x - 10, y: center.y + spot.y - 4, width: 20, height: 8)
            context.fill(Path(ellipseIn: rect), with: .color(Color(hex: 0x5A4632)))
        }
    }

    /// A building is a small block with a roof, with its card code on it. Card art can take its place later.
    private func drawBuilding(_ context: inout GraphicsContext, code: String, at center: CGPoint, rise: Double) {
        let w = iso.tileWidth * 0.32
        let h = iso.tileHeight * 0.32
        let height = 26 * rise
        let wallHex: UInt32 = code.hasPrefix("S") ? 0xE2C27A : code.hasPrefix("L") ? 0xD8CBB0 : 0xE7D3A8
        let wall = Color(hex: wallHex)
        let roof = code.hasPrefix("S") ? Color(hex: 0x8A6A3A) : Color(hex: 0x8A4B36)
        var left = Path()
        left.addLines([
            CGPoint(x: center.x - w, y: center.y), CGPoint(x: center.x, y: center.y + h),
            CGPoint(x: center.x, y: center.y + h - height), CGPoint(x: center.x - w, y: center.y - height),
        ])
        left.closeSubpath()
        var right = Path()
        right.addLines([
            CGPoint(x: center.x + w, y: center.y), CGPoint(x: center.x, y: center.y + h),
            CGPoint(x: center.x, y: center.y + h - height), CGPoint(x: center.x + w, y: center.y - height),
        ])
        right.closeSubpath()
        var top = Path()
        top.addLines([
            CGPoint(x: center.x - w, y: center.y - height), CGPoint(x: center.x, y: center.y + h - height),
            CGPoint(x: center.x + w, y: center.y - height), CGPoint(x: center.x, y: center.y - h - height - 14 * rise),
        ])
        top.closeSubpath()
        context.fill(left, with: .color(wall))
        context.fill(right, with: .color(Color(hex: Charter.mix(wallHex, Charter.inkHex, 0.2))))
        context.fill(top, with: .color(roof))
        [left, right, top].forEach { context.stroke($0, with: .color(Charter.ink.opacity(0.6)), lineWidth: 0.8) }
        context.draw(
            Text(code).font(Charter.font(11, weight: .bold)).foregroundStyle(Charter.ink),
            at: CGPoint(x: center.x, y: center.y + h + 7)
        )
    }

    // MARK: people

    private func drawPeople(_ context: inout GraphicsContext, time: Double) {
        model.cells.forEach { cell in
            guard let clergy = cell.tile?.clergy else { return }
            let center = iso.screen(cell.point.grid).cg
            drawMonk(
                &context, at: CGPoint(x: center.x + 16, y: center.y + 6),
                seat: Charter.seat(ofClergy: clergy), prior: clergy.hasPrefix("PRI"), step: 0
            )
        }
        let walk = model.walk
        let feet = iso.screen(walk.position(at: time)).cg
        let step = walk.isWalking(at: time) ? sin(time * 14) : 0
        drawMonk(&context, at: feet, seat: model.tableau?.seat, prior: true, step: step)
    }

    private func drawMonk(_ context: inout GraphicsContext, at feet: CGPoint, seat: Seat?, prior: Bool, step: Double) {
        let scale = prior ? 1.15 : 1
        var monk = context
        monk.translateBy(x: feet.x, y: feet.y - abs(step) * 2)
        monk.scaleBy(x: scale, y: scale)
        monk.fill(Path(ellipseIn: CGRect(x: -7, y: -2, width: 14, height: 5)), with: .color(Charter.ink.opacity(0.25)))
        var robe = Path()
        robe.addLines([CGPoint(x: -6 - step, y: 0), CGPoint(x: 6 + step, y: 0), CGPoint(x: 3, y: -16), CGPoint(x: -3, y: -16)])
        robe.closeSubpath()
        monk.fill(robe, with: .color(Charter.seat(seat)))
        monk.stroke(robe, with: .color(Charter.ink), lineWidth: 0.9)
        let hood = Path(ellipseIn: CGRect(x: -4.5, y: -24, width: 9, height: 9))
        monk.fill(hood, with: .color(Charter.hood(seat)))
        monk.stroke(hood, with: .color(Charter.ink), lineWidth: 0.9)
    }

    private func drawWisp(_ context: inout GraphicsContext, time: Double) {
        let center = model.wispTarget(at: time) ?? model.walk.position(at: time)
        let lift = Wisp.height(at: time)
        Wisp.lights(around: center, at: time).forEach { light in
            let p = iso.screen(light).cg
            let glow = CGRect(x: p.x - 12, y: p.y - lift - 12, width: 24, height: 24)
            context.fill(Path(ellipseIn: glow), with: .radialGradient(
                Gradient(colors: [Charter.lamp.opacity(0.75), Charter.lamp.opacity(0)]),
                center: CGPoint(x: glow.midX, y: glow.midY), startRadius: 0, endRadius: 12
            ))
            context.fill(Path(ellipseIn: CGRect(x: p.x - 2.5, y: p.y - lift - 2.5, width: 5, height: 5)), with: .color(.white))
        }
    }

    // MARK: effects

    private func drawEffects(_ context: inout GraphicsContext, time: Double) {
        model.effects.forEach { effect in
            guard let t = effect.progress(at: time) else { return }
            let center = iso.screen(effect.point.grid).cg
            switch effect.kind {
            case .treeFalls:
                drawTrees(&context, at: center, fall: t)
            case .peatCut:
                var faded = context
                faded.opacity = 1 - t
                drawMoor(&faded, at: CGPoint(x: center.x, y: center.y + 10 * t))
            case let .raised(code):
                drawBuilding(&context, code: code, at: center, rise: t)
            case .letter:
                let rect = CGRect(x: center.x - 8, y: center.y - 40 - 80 * t, width: 16, height: 11)
                var letter = context
                letter.opacity = 1 - t * t
                letter.fill(Path(rect), with: .color(Charter.plate))
                letter.stroke(Path(rect), with: .color(Charter.ink), lineWidth: 1)
                letter.fill(Path(ellipseIn: CGRect(x: rect.midX - 3, y: rect.midY - 3, width: 6, height: 6)), with: .color(Charter.accent))
            case .seal:
                let r = 14 * (1 - abs(t - 0.5))
                context.fill(Path(ellipseIn: CGRect(x: center.x - r, y: center.y - r * 0.6, width: 2 * r, height: 1.2 * r)), with: .color(Charter.accent.opacity(1 - t)))
            }
        }
    }
}

private struct SizeKey: PreferenceKey {
    static var defaultValue: CGSize = .zero
    static func reduce(value: inout CGSize, nextValue: () -> CGSize) { value = nextValue() }
}
