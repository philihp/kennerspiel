import KennerspielKit
import SwiftUI

/// Draws the things of the town that are not tiles: the monks, the wisp, the marks and the effects.
/// All sizes are design units of the tile standard (a tile is 256 wide), and the context has the world transform.
@MainActor
enum Painter {
    /// A monk. `feet` is the place on the ground. `step` moves the robe while the monk walks.
    static func monk(_ context: GraphicsContext, feet: CGPoint, seat: Seat?, prior: Bool, step: Double = 0, facing: Double = 1) {
        var monk = context
        monk.translateBy(x: feet.x, y: feet.y - abs(step) * 3)
        monk.scaleBy(x: (prior ? 1.15 : 1) * facing, y: prior ? 1.15 : 1)
        monk.fill(Path(ellipseIn: CGRect(x: -13, y: -4, width: 26, height: 9)), with: .color(Charter.ink.opacity(0.22)))
        let robe = Path { path in
            path.addLines([
                CGPoint(x: -11 - step * 2, y: 0), CGPoint(x: 11 + step * 2, y: 0), CGPoint(x: 6, y: -30), CGPoint(x: -6, y: -30),
            ])
            path.closeSubpath()
        }
        monk.fill(robe, with: .color(Charter.seat(seat)))
        monk.stroke(robe, with: .color(Charter.ink), lineWidth: 1.4)
        let belt = Path { path in
            path.move(to: CGPoint(x: -8, y: -14))
            path.addLine(to: CGPoint(x: 8, y: -14))
        }
        monk.stroke(belt, with: .color(Charter.ink.opacity(0.6)), lineWidth: 1.2)
        let hood = Path(ellipseIn: CGRect(x: -8.5, y: -45, width: 17, height: 17))
        monk.fill(hood, with: .color(Charter.hood(seat)))
        monk.stroke(hood, with: .color(Charter.ink), lineWidth: 1.4)
        monk.fill(Path(ellipseIn: CGRect(x: -1, y: -40, width: 8, height: 9)), with: .color(Color(hex: 0xF1D3B0)))
        if prior {
            let staff = Path { path in
                path.move(to: CGPoint(x: 13, y: 0))
                path.addLine(to: CGPoint(x: 13, y: -46))
                path.addQuadCurve(to: CGPoint(x: 6, y: -50), control: CGPoint(x: 13, y: -56))
            }
            monk.stroke(staff, with: .color(Charter.ink), style: StrokeStyle(lineWidth: 1.8, lineCap: .round))
        }
    }

    /// The rectangle of the world that a monk at `feet` covers.
    static func monkBounds(feet: ScreenPoint) -> ScreenRect {
        ScreenRect(x: feet.x - 22, y: feet.y - 62, width: 44, height: 70)
    }

    /// The two lights of the will-o-the-wisp.
    static func wisp(_ context: GraphicsContext, centre: GridPoint, time: Double, iso: Iso) {
        let lift = Wisp.height(at: time) * iso.rise
        Wisp.lights(around: centre, at: time).forEach { light in
            let ground = iso.world(light)
            let glow = CGRect(x: ground.x - 26, y: ground.y - lift - 26, width: 52.0, height: 52.0)
            context.fill(Path(ellipseIn: glow), with: .radialGradient(
                Gradient(colors: [Charter.lamp.opacity(0.8), Charter.lamp.opacity(0)]),
                center: CGPoint(x: glow.midX, y: glow.midY), startRadius: 0, endRadius: 26
            ))
            context.fill(Path(ellipseIn: CGRect(x: ground.x - 5, y: ground.y - lift - 5, width: 10.0, height: 10.0)), with: .color(.white))
            context.fill(Path(ellipseIn: CGRect(x: ground.x - 9, y: ground.y - 3, width: 18.0, height: 6.0)), with: .color(Charter.lamp.opacity(0.25)))
        }
    }

    static func diamond(_ point: LandPoint, iso: Iso, inset: Double = 1) -> Path {
        Path { path in
            path.addLines(iso.diamond(point, inset: inset).map(\.cg))
            path.closeSubpath()
        }
    }

    /// A mark on land that the player can choose for the next token of the move.
    static func mark(_ context: GraphicsContext, at point: LandPoint, iso: Iso) {
        let shape = diamond(point, iso: iso, inset: 0.9)
        context.fill(shape, with: .color(Charter.accent.opacity(0.16)))
        context.stroke(shape, with: .color(Charter.accent), style: StrokeStyle(lineWidth: 5, lineJoin: .round))
    }

    /// The border of locked land: the dashed line of a map.
    static func lockedBorder(_ context: GraphicsContext, at point: LandPoint, iso: Iso) {
        context.stroke(
            diamond(point, iso: iso, inset: 0.97), with: .color(Color(InkMap.ink).opacity(0.5)),
            style: StrokeStyle(lineWidth: 1.6, dash: [9, 7])
        )
    }

    static func effect(_ context: GraphicsContext, _ effect: SceneEffect, time: Double, atlas: TileAtlas, tileWidth: Double) {
        guard let t = effect.progress(at: time) else { return }
        let iso = atlas.iso
        let centre = iso.world(effect.point.grid)
        let origin = iso.canvasRect(effect.point)
        switch effect.kind {
        case .treeFalls:
            // The forest is not in the state now. Its trees fall and go.
            var falling = context
            falling.translateBy(x: centre.x, y: centre.y)
            falling.rotate(by: .degrees(80 * t * t))
            falling.translateBy(x: origin.x - centre.x, y: origin.y - centre.y)
            falling.opacity = 1 - max(0, t - 0.6) / 0.4
            atlas.art("LFO", .object, tileWidth: tileWidth)?.draw(in: falling)
        case .peatCut:
            var sinking = context
            sinking.translateBy(x: origin.x, y: origin.y + 24 * t)
            sinking.opacity = 1 - t
            atlas.art("LMO", .object, tileWidth: tileWidth)?.draw(in: sinking)
        case .raised:
            // The building is in the state now. Dust goes out from its base.
            (0 ..< 6).forEach { index in
                let angle = Double(index) / 6 * 2 * Double.pi
                let reach = 40 + 70 * t
                let puff = CGRect(
                    x: centre.x + cos(angle) * reach - 16, y: centre.y + sin(angle) * reach / 2 - 10 - 18 * t,
                    width: 32.0, height: 20.0
                )
                context.fill(Path(ellipseIn: puff), with: .color(Charter.plate.opacity(0.8 * (1 - t))))
            }
        case .letter:
            let rect = CGRect(x: centre.x - 16, y: centre.y - 90 - 170 * t, width: 32.0, height: 22.0)
            var letter = context
            letter.opacity = 1 - t * t
            letter.fill(Path(rect), with: .color(Charter.plate))
            letter.stroke(Path(rect), with: .color(Charter.ink), lineWidth: 1.6)
            letter.fill(Path(ellipseIn: CGRect(x: rect.midX - 5, y: rect.midY - 5, width: 10, height: 10)), with: .color(Charter.accent))
        case .seal:
            // The permit: a wax seal comes down on the land that the player opened.
            let radius = 30 * min(1, t * 4)
            var seal = context
            seal.opacity = t < 0.7 ? 1 : (1 - t) / 0.3
            let disc = CGRect(x: centre.x - radius, y: centre.y - radius * 0.6, width: 2 * radius, height: 1.2 * radius)
            seal.fill(Path(ellipseIn: disc), with: .color(Charter.accent))
            seal.stroke(Path(ellipseIn: disc.insetBy(dx: 6, dy: 4)), with: .color(Charter.plate.opacity(0.7)), lineWidth: 2)
        }
    }
}
