import Foundation

/// The lanes of the town. Each row of cells has a lane on its walk strip, and the actors walk on the lanes.
public enum Route {
    /// Where an actor stands at a cell: on the lane, in front of the door of the tile.
    public static func stand(at cell: LandPoint, doorU: Double = 0.5) -> GridPoint {
        TileSpace.grid(u: doorU, v: TileSpace.lane, in: cell)
    }

    /// The path between two places on lanes. To go to a different row, the actor crosses on the border
    /// between two columns, where no tall art is.
    public static func path(from start: GridPoint, to end: GridPoint) -> [GridPoint] {
        let middle = end.x.rounded()
        let crossing = end.x >= middle ? middle + 0.5 : middle - 0.5
        let corners = abs(start.y - end.y) < 0.01
            ? [start, end]
            : [start, GridPoint(x: crossing, y: start.y), GridPoint(x: crossing, y: end.y), end]
        return corners.reduce(into: [GridPoint]()) { accum, point in
            if accum.last != point { accum.append(point) }
        }
    }
}

/// The walk of the monk. This is presentation state only: the server does not know where the monk stands.
public struct Walk: Equatable, Sendable {
    public let path: [GridPoint]
    public let startTime: Double
    /// Tiles for each second.
    public let speed: Double

    public init(path: [GridPoint], startTime: Double, speed: Double = 2.2) {
        self.path = path
        self.startTime = startTime
        self.speed = speed
    }

    public static func standing(at point: GridPoint) -> Walk {
        Walk(path: [point], startTime: 0)
    }

    public func walking(to end: GridPoint, at time: Double) -> Walk {
        Walk(path: Route.path(from: position(at: time), to: end), startTime: time, speed: speed)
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

    /// The direction of the walk on the screen, for the monk: -1 is to the left, 1 is to the right.
    public func facing(at time: Double, iso: Iso) -> Double {
        let now = iso.world(position(at: time))
        let next = iso.world(position(at: time + 0.05))
        return next.x < now.x ? -1 : 1
    }
}

/// The will-o-the-wisp: two lights that turn around each other and follow the monk.
public enum Wisp {
    public static func lights(around centre: GridPoint, at time: Double, radius: Double = 0.16) -> [GridPoint] {
        let angle = time * 2.4
        return [0.0, Double.pi].map { phase in
            GridPoint(
                x: centre.x + 0.3 + cos(angle + phase) * radius,
                y: centre.y + 0.3 + sin(angle + phase) * radius
            )
        }
    }

    /// The height of the lights over the ground, in tile sides. They go up and down slowly.
    public static func height(at time: Double) -> Double {
        0.62 + sin(time * 1.7) * 0.06
    }
}
