import Foundation

/// The camera of the town: the place of the world in the middle of the view, and the zoom.
/// One design unit of a tile is one point on the screen when a tile is 256 points wide.
public struct Camera: Equatable, Sendable {
    /// The place of the world (in design units) that is in the middle of the view.
    public var centre: ScreenPoint
    /// The width of one tile on the screen, in points.
    public var tileWidth: Double

    /// The zoom steps of the tile standard.
    public static let steps: [Double] = [64, 128, 256]
    public static let range: ClosedRange<Double> = 48 ... 320

    public init(centre: ScreenPoint = ScreenPoint(x: 0, y: 0), tileWidth: Double = 128) {
        self.centre = centre
        self.tileWidth = tileWidth
    }

    public func scale(_ iso: Iso) -> Double { tileWidth / iso.tileWidth }

    public func toView(_ world: ScreenPoint, viewSize: ScreenPoint, iso: Iso) -> ScreenPoint {
        let k = scale(iso)
        return ScreenPoint(x: viewSize.x / 2 + (world.x - centre.x) * k, y: viewSize.y / 2 + (world.y - centre.y) * k)
    }

    public func toWorld(_ view: ScreenPoint, viewSize: ScreenPoint, iso: Iso) -> ScreenPoint {
        let k = scale(iso)
        return ScreenPoint(x: centre.x + (view.x - viewSize.x / 2) / k, y: centre.y + (view.y - viewSize.y / 2) / k)
    }

    /// The part of the world that the view shows.
    public func visible(viewSize: ScreenPoint, iso: Iso) -> ScreenRect {
        let k = scale(iso)
        return ScreenRect(
            x: centre.x - viewSize.x / 2 / k, y: centre.y - viewSize.y / 2 / k,
            width: viewSize.x / k, height: viewSize.y / k
        )
    }

    /// The camera after a drag of the view, in points.
    public func panned(by drag: ScreenPoint, iso: Iso) -> Camera {
        let k = scale(iso)
        return Camera(centre: ScreenPoint(x: centre.x - drag.x / k, y: centre.y - drag.y / k), tileWidth: tileWidth)
    }

    public func zoomed(by factor: Double) -> Camera {
        Camera(centre: centre, tileWidth: min(max(tileWidth * factor, Self.range.lowerBound), Self.range.upperBound))
    }

    /// The camera at the zoom step that is nearest to its zoom.
    public func snapped() -> Camera {
        let step = Self.steps.min { abs($0 - tileWidth) < abs($1 - tileWidth) } ?? tileWidth
        return Camera(centre: centre, tileWidth: step)
    }

    /// The next zoom step, and the smallest step after the largest.
    public func nextStep() -> Camera {
        let next = Self.steps.first { $0 > tileWidth + 1 } ?? Self.steps[0]
        return Camera(centre: centre, tileWidth: next)
    }

    public func looking(at point: ScreenPoint) -> Camera {
        Camera(centre: point, tileWidth: tileWidth)
    }
}
