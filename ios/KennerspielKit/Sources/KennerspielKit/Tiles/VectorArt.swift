import Foundation

/// A colour with parts from 0 to 1.
public struct RGB: Equatable, Hashable, Sendable {
    public let red: Double
    public let green: Double
    public let blue: Double

    public init(red: Double, green: Double, blue: Double) {
        self.red = red
        self.green = green
        self.blue = blue
    }

    public init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }

    /// Reads "#rrggbb" or "#rgb".
    public init?(css: String) {
        let digits = css.trimmingCharacters(in: .whitespaces).dropFirst()
        guard css.hasPrefix("#"), let value = UInt32(digits, radix: 16) else { return nil }
        switch digits.count {
        case 6: self.init(hex: value)
        case 3: self.init(hex: ((value & 0xF00) * 0x1100) | ((value & 0x0F0) * 0x110) | ((value & 0x00F) * 0x11))
        default: return nil
        }
    }

    public static let black = RGB(red: 0, green: 0, blue: 0)

    public var luminance: Double { 0.299 * red + 0.587 * green + 0.114 * blue }

    /// Mixes two colours: t = 0 gives this colour, t = 1 gives the other colour.
    public func mixed(with other: RGB, _ t: Double) -> RGB {
        RGB(
            red: red + (other.red - red) * t,
            green: green + (other.green - green) * t,
            blue: blue + (other.blue - blue) * t
        )
    }
}

/// How to paint a shape. `tint` is `currentColor` in the SVG file: the seat colour of the owner.
public enum Paint: Equatable, Hashable, Sendable {
    case color(RGB)
    case tint
}

public enum PathElement: Equatable, Sendable {
    case move(ScreenPoint)
    case line(ScreenPoint)
    case quad(control: ScreenPoint, to: ScreenPoint)
    case cubic(control1: ScreenPoint, control2: ScreenPoint, to: ScreenPoint)
    case close

    func mapPoints(_ f: (ScreenPoint) -> ScreenPoint) -> PathElement {
        switch self {
        case let .move(p): .move(f(p))
        case let .line(p): .line(f(p))
        case let .quad(c, p): .quad(control: f(c), to: f(p))
        case let .cubic(c1, c2, p): .cubic(control1: f(c1), control2: f(c2), to: f(p))
        case .close: .close
        }
    }

    var points: [ScreenPoint] {
        switch self {
        case let .move(p), let .line(p): [p]
        case let .quad(c, p): [c, p]
        case let .cubic(c1, c2, p): [c1, c2, p]
        case .close: []
        }
    }
}

public enum LineCap: String, Equatable, Sendable {
    case butt, round, square
}

public enum LineJoin: String, Equatable, Sendable {
    case miter, round, bevel
}

public struct VectorStroke: Equatable, Sendable {
    public let paint: Paint
    public let width: Double
    public let cap: LineCap
    public let join: LineJoin
    public let opacity: Double

    public init(paint: Paint, width: Double, cap: LineCap = .butt, join: LineJoin = .miter, opacity: Double = 1) {
        self.paint = paint
        self.width = width
        self.cap = cap
        self.join = join
        self.opacity = opacity
    }
}

/// One element of a tile, ready to draw: a path in the coordinates of the tile canvas, and its paint.
public struct VectorShape: Equatable, Sendable {
    public let elements: [PathElement]
    public let fill: Paint?
    public let fillOpacity: Double
    public let stroke: VectorStroke?

    public init(elements: [PathElement], fill: Paint?, fillOpacity: Double = 1, stroke: VectorStroke? = nil) {
        self.elements = elements
        self.fill = fill
        self.fillOpacity = fillOpacity
        self.stroke = stroke
    }
}

/// The art of one tile layer. It is vector data: the app draws it at any zoom without a bitmap.
public struct VectorArt: Equatable, Sendable {
    public let width: Double
    public let height: Double
    public let shapes: [VectorShape]

    public init(width: Double, height: Double, shapes: [VectorShape]) {
        self.width = width
        self.height = height
        self.shapes = shapes
    }

    /// The smallest rectangle that holds all points of the art (control points included).
    public var bounds: ScreenRect? {
        let points = shapes.flatMap { $0.elements.flatMap(\.points) }
        guard let first = points.first else { return nil }
        let box = points.reduce((first.x, first.y, first.x, first.y)) { box, p in
            (min(box.0, p.x), min(box.1, p.y), max(box.2, p.x), max(box.3, p.y))
        }
        return ScreenRect(x: box.0, y: box.1, width: box.2 - box.0, height: box.3 - box.1)
    }
}

/// An affine transform: x' = a x + c y + tx, y' = b x + d y + ty.
public struct Affine: Equatable, Sendable {
    public let a: Double
    public let b: Double
    public let c: Double
    public let d: Double
    public let tx: Double
    public let ty: Double

    public init(a: Double, b: Double, c: Double, d: Double, tx: Double, ty: Double) {
        self.a = a
        self.b = b
        self.c = c
        self.d = d
        self.tx = tx
        self.ty = ty
    }

    public static let identity = Affine(a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0)

    public static func translation(_ x: Double, _ y: Double) -> Affine {
        Affine(a: 1, b: 0, c: 0, d: 1, tx: x, ty: y)
    }

    public static func scale(_ x: Double, _ y: Double) -> Affine {
        Affine(a: x, b: 0, c: 0, d: y, tx: 0, ty: 0)
    }

    public static func rotation(degrees: Double) -> Affine {
        let radians = degrees * .pi / 180
        return Affine(a: cos(radians), b: sin(radians), c: -sin(radians), d: cos(radians), tx: 0, ty: 0)
    }

    public func apply(_ p: ScreenPoint) -> ScreenPoint {
        ScreenPoint(x: a * p.x + c * p.y + tx, y: b * p.x + d * p.y + ty)
    }

    /// The transform that does `inner` first and then this transform.
    public func after(_ inner: Affine) -> Affine {
        Affine(
            a: a * inner.a + c * inner.b,
            b: b * inner.a + d * inner.b,
            c: a * inner.c + c * inner.d,
            d: b * inner.c + d * inner.d,
            tx: a * inner.tx + c * inner.ty + tx,
            ty: b * inner.tx + d * inner.ty + ty
        )
    }

    /// How much the transform makes a line wider: the square root of the area factor.
    public var lineScale: Double { abs(a * d - b * c).squareRoot() }

    /// Reads the `transform` attribute of SVG: a list of matrix, translate, scale and rotate.
    public static func parse(_ text: String) -> Affine {
        let pattern = #"(matrix|translate|scale|rotate)\s*\(([^)]*)\)"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return .identity }
        let whole = NSRange(text.startIndex..., in: text)
        return regex.matches(in: text, range: whole).reduce(Affine.identity) { accum, match in
            guard let name = Range(match.range(at: 1), in: text), let list = Range(match.range(at: 2), in: text)
            else { return accum }
            return accum.after(single(String(text[name]), NumberList.parse(String(text[list]))))
        }
    }

    static func single(_ name: String, _ n: [Double]) -> Affine {
        switch (name, n.count) {
        case ("matrix", 6): Affine(a: n[0], b: n[1], c: n[2], d: n[3], tx: n[4], ty: n[5])
        case ("translate", 1): .translation(n[0], 0)
        case ("translate", 2): .translation(n[0], n[1])
        case ("scale", 1): .scale(n[0], n[0])
        case ("scale", 2): .scale(n[0], n[1])
        case ("rotate", 1): .rotation(degrees: n[0])
        case ("rotate", 3): Affine.translation(n[1], n[2]).after(.rotation(degrees: n[0])).after(.translation(-n[1], -n[2]))
        default: .identity
        }
    }
}

/// Reads a list of numbers as SVG writes them: "1,2 3-4 .5e1".
public enum NumberList {
    public static func parse(_ text: String) -> [Double] {
        guard let regex = try? NSRegularExpression(pattern: #"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?"#) else { return [] }
        return regex.matches(in: text, range: NSRange(text.startIndex..., in: text)).compactMap { match in
            Range(match.range, in: text).flatMap { Double(text[$0]) }
        }
    }
}
