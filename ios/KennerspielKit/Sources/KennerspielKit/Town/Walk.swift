import Foundation

/// The walk of the monk. This is presentation state only: the server does not know where the monk stands.
public struct Walk: Equatable, Sendable {
    public let path: [GridPoint]
    public let startTime: Double
    /// Tiles for each second.
    public let speed: Double

    public init(path: [GridPoint], startTime: Double, speed: Double = 2.5) {
        self.path = path
        self.startTime = startTime
        self.speed = speed
    }

    public static func standing(at point: GridPoint) -> Walk {
        Walk(path: [point], startTime: 0)
    }

    /// The monk walks on the roads between the tiles: first along the column, then along the row.
    public static func path(from start: GridPoint, to end: LandPoint) -> [GridPoint] {
        let corner = GridPoint(x: end.grid.x, y: start.y)
        return [start, corner, end.grid].reduce(into: [GridPoint]()) { accum, point in
            if accum.last != point { accum.append(point) }
        }
    }

    public func walking(to end: LandPoint, at time: Double) -> Walk {
        Walk(path: Self.path(from: position(at: time), to: end), startTime: time, speed: speed)
    }

    public var length: Double {
        zip(path, path.dropFirst()).map { $0.distance(to: $1) }.reduce(0, +)
    }

    public var duration: Double { length / speed }
    public var destination: GridPoint { path.last ?? GridPoint(x: 0, y: 0) }

    public func isWalking(at time: Double) -> Bool { time - startTime < duration }

    public func position(at time: Double) -> GridPoint {
        let travelled = max(0, time - startTime) * speed
        let legs = Array(zip(path, path.dropFirst()))
        let result = legs.reduce((remaining: travelled, point: path.first ?? destination, done: false)) { accum, leg in
            if accum.done { return accum }
            let length = leg.0.distance(to: leg.1)
            if accum.remaining <= length, length > 0 {
                return (0, leg.0.lerp(to: leg.1, accum.remaining / length), true)
            }
            return (accum.remaining - length, leg.1, false)
        }
        return result.point
    }

    /// The direction of the walk, for the monk sprite: -1 is to the left of the screen, 1 is to the right.
    public func facing(at time: Double, iso: Iso) -> Double {
        let now = iso.screen(position(at: time))
        let next = iso.screen(position(at: time + 0.05))
        return next.x < now.x ? -1 : 1
    }
}

/// The will-o-the-wisp: two lights that turn around each other and follow the monk.
public enum Wisp {
    public static func lights(around center: GridPoint, at time: Double, radius: Double = 0.18) -> [GridPoint] {
        let angle = time * 2.4
        return [0.0, Double.pi].map { phase in
            GridPoint(
                x: center.x - 0.35 + cos(angle + phase) * radius,
                y: center.y - 0.35 + sin(angle + phase) * radius
            )
        }
    }

    /// The height of the lights over the ground, in points. They go up and down slowly.
    public static func height(at time: Double) -> Double {
        38 + sin(time * 1.7) * 6
    }
}
