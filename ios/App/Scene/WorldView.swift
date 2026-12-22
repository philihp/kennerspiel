import KennerspielKit
import SwiftUI

/// The isometric town, drawn from vector tiles. It shows the state of the server and the presentation state of
/// the store: the walk of the monk, the wisp, and the effects.
///
/// There are two canvases. The lower one has the land and the buildings, and draws again only when the estate or
/// the camera changes. The upper one has the things that move, and draws each frame.
struct WorldView: View {
    let store: GameStore
    let atlas: TileAtlas
    @Binding var camera: Camera
    /// While true, the camera looks at the monk.
    @Binding var follows: Bool
    var interactive = true

    @State private var dragStart: Camera?
    @State private var pinchStart: Camera?

    var body: some View {
        GeometryReader { proxy in
            let size = ScreenPoint(proxy.size)
            TimelineView(.animation) { timeline in
                let time = timeline.date.timeIntervalSinceReferenceDate
                let view = shot(at: time)
                ZStack {
                    LandLayer(
                        plan: store.plan,
                        marks: marks,
                        seat: store.tableau?.seat,
                        camera: view,
                        size: size,
                        atlas: atlas
                    )
                    .equatable()
                    Canvas { context, _ in
                        drawActors(context, camera: view, size: size, time: time)
                    }
                    .allowsHitTesting(false)
                }
            }
            .contentShape(Rectangle())
            .gesture(interactive ? drag(size: size) : nil)
            .simultaneousGesture(interactive ? pinch : nil)
            .simultaneousGesture(interactive ? tap(size: size) : nil)
        }
        .background(Charter.backdrop)
    }

    /// The cells with a mark: the places and the cards that the server lists for the next token.
    private var marks: [LandPoint] {
        let cards = store.cards
        let places = store.places
        return store.cells
            .filter { cell in places[cell.point] != nil || cell.land?.erection.map(cards.contains) == true }
            .map(\.point)
    }

    /// The camera for a time: it looks at the monk while it follows the monk.
    private func shot(at time: Double) -> Camera {
        guard follows, store.isHome else { return camera }
        let monk = atlas.iso.world(store.walk.position(at: time))
        return camera.looking(at: ScreenPoint(x: monk.x, y: monk.y - 60))
    }

    // MARK: moving things

    private func drawActors(_ context: GraphicsContext, camera: Camera, size: ScreenPoint, time: Double) {
        let iso = atlas.iso
        var world = context
        world.translateBy(x: size.x / 2, y: size.y / 2)
        world.scaleBy(x: camera.scale(iso), y: camera.scale(iso))
        world.translateBy(x: -camera.centre.x, y: -camera.centre.y)

        if store.isHome {
            let position = store.walk.position(at: time)
            let feet = iso.world(position)
            let walking = store.walk.isWalking(at: time)
            Painter.monk(
                world, feet: feet.cg, seat: store.tableau?.seat, prior: true,
                step: walking ? sin(time * 12) : 0, facing: store.walk.facing(at: time, iso: iso)
            )
            // The tall art in front of the monk covers the monk. Draw it again, only where the monk is.
            let bounds = Painter.monkBounds(feet: feet)
            var front = world
            front.clip(to: Path(bounds.cg))
            ScenePlanner.occluders(of: position, bounds: bounds, in: store.plan, tileset: atlas.tileset, iso: iso)
                .forEach { sprite in
                    LandLayer.draw(sprite, in: front, atlas: atlas, tileWidth: camera.tileWidth, seat: store.tableau?.seat)
                }
        }
        store.effects.forEach { Painter.effect(world, $0, time: time, atlas: atlas, tileWidth: camera.tileWidth) }
        if store.isHome {
            Painter.wisp(world, centre: store.wispCentre(at: time), time: time, iso: iso)
        }
    }

    // MARK: gestures

    private func drag(size _: ScreenPoint) -> some Gesture {
        DragGesture(minimumDistance: 8)
            .onChanged { value in
                let start = dragStart ?? shot(at: store.now)
                dragStart = start
                follows = false
                camera = start.panned(by: ScreenPoint(x: value.translation.width, y: value.translation.height), iso: atlas.iso)
            }
            .onEnded { _ in dragStart = nil }
    }

    private var pinch: some Gesture {
        MagnifyGesture()
            .onChanged { value in
                let start = pinchStart ?? camera
                pinchStart = start
                camera = Camera(centre: camera.centre, tileWidth: start.zoomed(by: value.magnification).tileWidth)
            }
            .onEnded { _ in
                camera = camera.snapped()
                pinchStart = nil
            }
    }

    private func tap(size: ScreenPoint) -> some Gesture {
        SpatialTapGesture()
            .onEnded { value in
                let view = shot(at: store.now)
                let world = view.toWorld(ScreenPoint(value.location), viewSize: size, iso: atlas.iso)
                let point = ScenePlanner.pick(world, in: store.plan, tileset: atlas.tileset, iso: atlas.iso)
                guard store.cells.contains(where: { $0.point == point }) else { return }
                if store.isHome {
                    camera = view
                    follows = true
                }
                Task { await store.tapped(point) }
            }
    }
}

/// The land and the buildings of an estate, in the draw order of the tile standard.
struct LandLayer: View, Equatable {
    let plan: ScenePlan
    let marks: [LandPoint]
    let seat: Seat?
    let camera: Camera
    let size: ScreenPoint
    let atlas: TileAtlas

    nonisolated static func == (lhs: LandLayer, rhs: LandLayer) -> Bool {
        lhs.camera == rhs.camera && lhs.size == rhs.size && lhs.seat == rhs.seat && lhs.marks == rhs.marks
            && lhs.plan == rhs.plan
    }

    var body: some View {
        Canvas { context, _ in
            let iso = atlas.iso
            let visible = camera.visible(viewSize: size, iso: iso)
            let shown = { (sprite: Sprite) in iso.canvasRect(sprite.point).intersects(visible) }
            var world = context
            world.translateBy(x: size.x / 2, y: size.y / 2)
            world.scaleBy(x: camera.scale(iso), y: camera.scale(iso))
            world.translateBy(x: -camera.centre.x, y: -camera.centre.y)

            let draw = { (sprite: Sprite) in
                Self.draw(sprite, in: world, atlas: atlas, tileWidth: camera.tileWidth, seat: seat)
            }
            plan.grounds.filter(shown).forEach(draw)
            plan.grounds.filter { $0.inked && shown($0) }.forEach { Painter.lockedBorder(world, at: $0.point, iso: iso) }
            plan.overlays.filter(shown).forEach(draw)
            marks.forEach { Painter.mark(world, at: $0, iso: iso) }
            plan.stage.forEach { item in
                switch item {
                case let .sprite(sprite):
                    if shown(sprite) { draw(sprite) }
                case let .figure(figure):
                    Painter.monk(world, feet: iso.world(figure.at).cg, seat: figure.seat, prior: figure.prior)
                }
            }
        }
    }

    /// Draws one tile layer at its cell. The context has the world transform.
    @MainActor
    static func draw(_ sprite: Sprite, in context: GraphicsContext, atlas: TileAtlas, tileWidth: Double, seat: Seat?) {
        guard let art = atlas.art(sprite.tile, sprite.layer, tileWidth: tileWidth, inked: sprite.inked, seat: seat) else { return }
        let origin = atlas.iso.canvasRect(sprite.point)
        var tile = context
        tile.translateBy(x: origin.x, y: origin.y)
        art.draw(in: tile)
    }
}
