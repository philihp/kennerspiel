import Foundation

/// Reads the `d` attribute of an SVG path. The result has absolute points and only lines and Bézier curves:
/// an arc becomes cubic curves.
public enum PathData {
    struct State {
        var elements: [PathElement] = []
        var current = ScreenPoint(x: 0, y: 0)
        var start = ScreenPoint(x: 0, y: 0)
        /// The last control point, for the smooth commands S and T.
        var control: ScreenPoint?
        var lastCommand: Character = " "
    }

    public static func parse(_ d: String) -> [PathElement] {
        segments(d).reduce(into: State()) { state, segment in
            apply(segment.command, segment.numbers, to: &state)
        }.elements
    }

    /// Splits "M1 2L3 4" into its commands with their numbers.
    static func segments(_ d: String) -> [(command: Character, numbers: [Double])] {
        guard let regex = try? NSRegularExpression(pattern: #"([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)"#) else { return [] }
        return regex.matches(in: d, range: NSRange(d.startIndex..., in: d)).compactMap { match in
            guard let command = Range(match.range(at: 1), in: d), let rest = Range(match.range(at: 2), in: d),
                  let letter = d[command].first
            else { return nil }
            return (letter, numbers(String(d[rest]), arc: letter == "A" || letter == "a"))
        }
    }

    /// The flags of an arc can have no separator ("a1 1 0 01 2 3"), so an arc needs its own reader.
    static func numbers(_ text: String, arc: Bool) -> [Double] {
        guard arc else { return NumberList.parse(text) }
        let number = #"([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)"#
        let gap = #"[\s,]*"#
        let pattern = [number, number, number, "([01])", "([01])", number, number].joined(separator: gap)
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        return regex.matches(in: text, range: NSRange(text.startIndex..., in: text)).flatMap { match in
            (1 ... 7).compactMap { index in Range(match.range(at: index), in: text).flatMap { Double(text[$0]) } }
        }
    }

    static func chunks(_ numbers: [Double], _ size: Int) -> [[Double]] {
        guard size > 0 else { return [[]] }
        return stride(from: 0, to: numbers.count - size + 1, by: size).map { Array(numbers[$0 ..< $0 + size]) }
    }

    static func apply(_ command: Character, _ numbers: [Double], to state: inout State) {
        let relative = command.isLowercase
        let offset = { (state: State) in relative ? state.current : ScreenPoint(x: 0, y: 0) }
        switch command {
        case "M", "m":
            chunks(numbers, 2).enumerated().forEach { index, n in
                let point = ScreenPoint(x: n[0], y: n[1]) + offset(state)
                state.elements.append(index == 0 ? .move(point) : .line(point))
                state.current = point
                if index == 0 { state.start = point }
            }
            state.control = nil
        case "L", "l":
            chunks(numbers, 2).forEach { n in
                let point = ScreenPoint(x: n[0], y: n[1]) + offset(state)
                state.elements.append(.line(point))
                state.current = point
            }
            state.control = nil
        case "H", "h":
            numbers.forEach { x in
                let point = ScreenPoint(x: x + (relative ? state.current.x : 0), y: state.current.y)
                state.elements.append(.line(point))
                state.current = point
            }
            state.control = nil
        case "V", "v":
            numbers.forEach { y in
                let point = ScreenPoint(x: state.current.x, y: y + (relative ? state.current.y : 0))
                state.elements.append(.line(point))
                state.current = point
            }
            state.control = nil
        case "C", "c":
            chunks(numbers, 6).forEach { n in
                let base = offset(state)
                let (c1, c2, end) = (ScreenPoint(x: n[0], y: n[1]) + base, ScreenPoint(x: n[2], y: n[3]) + base, ScreenPoint(x: n[4], y: n[5]) + base)
                state.elements.append(.cubic(control1: c1, control2: c2, to: end))
                state.current = end
                state.control = c2
            }
        case "S", "s":
            chunks(numbers, 4).forEach { n in
                let base = offset(state)
                let c1 = "CcSs".contains(state.lastCommand) ? reflect(state.control, around: state.current) : state.current
                let (c2, end) = (ScreenPoint(x: n[0], y: n[1]) + base, ScreenPoint(x: n[2], y: n[3]) + base)
                state.elements.append(.cubic(control1: c1, control2: c2, to: end))
                state.current = end
                state.control = c2
                state.lastCommand = command
            }
        case "Q", "q":
            chunks(numbers, 4).forEach { n in
                let base = offset(state)
                let (control, end) = (ScreenPoint(x: n[0], y: n[1]) + base, ScreenPoint(x: n[2], y: n[3]) + base)
                state.elements.append(.quad(control: control, to: end))
                state.current = end
                state.control = control
            }
        case "T", "t":
            chunks(numbers, 2).forEach { n in
                let control = "QqTt".contains(state.lastCommand) ? reflect(state.control, around: state.current) : state.current
                let end = ScreenPoint(x: n[0], y: n[1]) + offset(state)
                state.elements.append(.quad(control: control, to: end))
                state.current = end
                state.control = control
                state.lastCommand = command
            }
        case "A", "a":
            chunks(numbers, 7).forEach { n in
                let end = ScreenPoint(x: n[5], y: n[6]) + offset(state)
                state.elements.append(contentsOf: arc(
                    from: state.current, to: end, rx: n[0], ry: n[1], rotation: n[2], large: n[3] != 0, sweep: n[4] != 0
                ))
                state.current = end
            }
            state.control = nil
        case "Z", "z":
            state.elements.append(.close)
            state.current = state.start
            state.control = nil
        default:
            break
        }
        state.lastCommand = command
    }

    static func reflect(_ control: ScreenPoint?, around point: ScreenPoint) -> ScreenPoint {
        control.map { ScreenPoint(x: 2 * point.x - $0.x, y: 2 * point.y - $0.y) } ?? point
    }

    /// An elliptic arc as cubic curves (SVG 1.1 appendix F.6: from the end points to the centre).
    static func arc(
        from p0: ScreenPoint, to p1: ScreenPoint, rx radiusX: Double, ry radiusY: Double,
        rotation: Double, large: Bool, sweep: Bool
    ) -> [PathElement] {
        if p0 == p1 { return [] }
        if radiusX == 0 || radiusY == 0 { return [.line(p1)] }
        let phi = rotation * .pi / 180
        let (cosPhi, sinPhi) = (cos(phi), sin(phi))
        let (dx, dy) = ((p0.x - p1.x) / 2, (p0.y - p1.y) / 2)
        let (x1, y1) = (cosPhi * dx + sinPhi * dy, -sinPhi * dx + cosPhi * dy)
        let lambda = (x1 * x1) / (radiusX * radiusX) + (y1 * y1) / (radiusY * radiusY)
        let grow = lambda > 1 ? lambda.squareRoot() : 1
        let (rx, ry) = (abs(radiusX) * grow, abs(radiusY) * grow)
        let top = max(0, rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1)
        let bottom = rx * rx * y1 * y1 + ry * ry * x1 * x1
        let factor = (large == sweep ? -1.0 : 1.0) * (bottom == 0 ? 0 : (top / bottom).squareRoot())
        let (cxp, cyp) = (factor * rx * y1 / ry, -factor * ry * x1 / rx)
        let centre = ScreenPoint(
            x: cosPhi * cxp - sinPhi * cyp + (p0.x + p1.x) / 2,
            y: sinPhi * cxp + cosPhi * cyp + (p0.y + p1.y) / 2
        )
        let startAngle = atan2((y1 - cyp) / ry, (x1 - cxp) / rx)
        let endAngle = atan2((-y1 - cyp) / ry, (-x1 - cxp) / rx)
        let rawSweep = endAngle - startAngle
        let sweepAngle = sweep
            ? (rawSweep < 0 ? rawSweep + 2 * .pi : rawSweep)
            : (rawSweep > 0 ? rawSweep - 2 * .pi : rawSweep)
        let count = max(1, Int((abs(sweepAngle) / (.pi / 2)).rounded(.up)))
        let step = sweepAngle / Double(count)
        let handle = 4.0 / 3.0 * tan(step / 4)
        let onEllipse = { (angle: Double) -> ScreenPoint in
            ScreenPoint(
                x: centre.x + rx * cos(angle) * cosPhi - ry * sin(angle) * sinPhi,
                y: centre.y + rx * cos(angle) * sinPhi + ry * sin(angle) * cosPhi
            )
        }
        let tangent = { (angle: Double) -> ScreenPoint in
            ScreenPoint(
                x: -rx * sin(angle) * cosPhi - ry * cos(angle) * sinPhi,
                y: -rx * sin(angle) * sinPhi + ry * cos(angle) * cosPhi
            )
        }
        return (0 ..< count).map { index in
            let (a0, a1) = (startAngle + Double(index) * step, startAngle + Double(index + 1) * step)
            let (q0, q1, t0, t1) = (onEllipse(a0), onEllipse(a1), tangent(a0), tangent(a1))
            return .cubic(
                control1: ScreenPoint(x: q0.x + handle * t0.x, y: q0.y + handle * t0.y),
                control2: ScreenPoint(x: q1.x - handle * t1.x, y: q1.y - handle * t1.y),
                to: index == count - 1 ? p1 : q1
            )
        }
    }
}
