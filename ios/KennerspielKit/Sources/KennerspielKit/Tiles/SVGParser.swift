import Foundation
#if canImport(FoundationXML)
    import FoundationXML
#endif

/// Reads a tile file. The tiles use a small subset of SVG 1.1 (see the tile standard):
/// svg, g, path, polygon, polyline, rect, circle, ellipse and line, with solid fill, stroke, opacity and transform.
/// The parser ignores all other elements, for example metadata.
public enum SVGParser {
    public static func parse(_ data: Data) -> VectorArt? {
        let reader = Reader()
        let parser = XMLParser(data: data)
        parser.delegate = reader
        guard parser.parse(), let size = reader.size else { return nil }
        return VectorArt(width: size.x, height: size.y, shapes: reader.shapes)
    }

    public static func parse(_ text: String) -> VectorArt? {
        parse(Data(text.utf8))
    }

    /// The paint attributes that a group gives to its children.
    struct Style: Equatable {
        var fill: Paint? = .color(.black)
        var stroke: Paint?
        var strokeWidth: Double = 1
        var cap: LineCap = .butt
        var join: LineJoin = .miter
        var opacity: Double = 1
        var fillOpacity: Double = 1
        var strokeOpacity: Double = 1
        var transform: Affine = .identity

        func merged(with attributes: [String: String]) -> Style {
            var next = self
            if let value = attributes["fill"] { next.fill = SVGParser.paint(value) }
            if let value = attributes["stroke"] { next.stroke = SVGParser.paint(value) }
            if let value = attributes["stroke-width"].flatMap(Double.init) { next.strokeWidth = value }
            if let value = attributes["stroke-linecap"].flatMap(LineCap.init(rawValue:)) { next.cap = value }
            if let value = attributes["stroke-linejoin"].flatMap(LineJoin.init(rawValue:)) { next.join = value }
            if let value = attributes["fill-opacity"].flatMap(Double.init) { next.fillOpacity = value }
            if let value = attributes["stroke-opacity"].flatMap(Double.init) { next.strokeOpacity = value }
            // The opacity of a group applies to each child. This is the same as SVG when the children do not overlap.
            if let value = attributes["opacity"].flatMap(Double.init) { next.opacity = opacity * value }
            if let value = attributes["transform"] { next.transform = transform.after(Affine.parse(value)) }
            return next
        }

        func shape(_ elements: [PathElement]) -> VectorShape? {
            let visibleFill = fill.flatMap { fillOpacity * opacity > 0 ? $0 : nil }
            let line = stroke.flatMap { paint -> VectorStroke? in
                let width = strokeWidth * transform.lineScale
                return width > 0 && strokeOpacity * opacity > 0
                    ? VectorStroke(paint: paint, width: width, cap: cap, join: join, opacity: strokeOpacity * opacity)
                    : nil
            }
            guard !elements.isEmpty, visibleFill != nil || line != nil else { return nil }
            return VectorShape(
                elements: elements.map { $0.mapPoints(transform.apply) },
                fill: visibleFill, fillOpacity: fillOpacity * opacity, stroke: line
            )
        }
    }

    static func paint(_ value: String) -> Paint? {
        switch value.trimmingCharacters(in: .whitespaces) {
        case "none", "transparent": nil
        case "currentColor": .tint
        case let other: RGB(css: other).map(Paint.color)
        }
    }

    /// The path of a basic shape, before its transform.
    static func geometry(_ name: String, _ attributes: [String: String]) -> [PathElement] {
        let number = { (key: String) in attributes[key].flatMap(Double.init) ?? 0 }
        switch name {
        case "path":
            return PathData.parse(attributes["d"] ?? "")
        case "polygon", "polyline":
            let points = PathData.chunks(NumberList.parse(attributes["points"] ?? ""), 2).map { ScreenPoint(x: $0[0], y: $0[1]) }
            let lines = points.enumerated().map { index, point in index == 0 ? PathElement.move(point) : .line(point) }
            return lines.isEmpty ? [] : lines + (name == "polygon" ? [.close] : [])
        case "rect":
            let (x, y, w, h) = (number("x"), number("y"), number("width"), number("height"))
            return w > 0 && h > 0
                ? [.move(ScreenPoint(x: x, y: y)), .line(ScreenPoint(x: x + w, y: y)), .line(ScreenPoint(x: x + w, y: y + h)), .line(ScreenPoint(x: x, y: y + h)), .close]
                : []
        case "circle":
            return ellipse(cx: number("cx"), cy: number("cy"), rx: number("r"), ry: number("r"))
        case "ellipse":
            return ellipse(cx: number("cx"), cy: number("cy"), rx: number("rx"), ry: number("ry"))
        case "line":
            return [.move(ScreenPoint(x: number("x1"), y: number("y1"))), .line(ScreenPoint(x: number("x2"), y: number("y2")))]
        default:
            return []
        }
    }

    /// An ellipse as four cubic curves.
    static func ellipse(cx: Double, cy: Double, rx: Double, ry: Double) -> [PathElement] {
        guard rx > 0, ry > 0 else { return [] }
        let k = 0.5522847498307936
        let p = { (x: Double, y: Double) in ScreenPoint(x: cx + x * rx, y: cy + y * ry) }
        return [
            .move(p(1, 0)),
            .cubic(control1: p(1, k), control2: p(k, 1), to: p(0, 1)),
            .cubic(control1: p(-k, 1), control2: p(-1, k), to: p(-1, 0)),
            .cubic(control1: p(-1, -k), control2: p(-k, -1), to: p(0, -1)),
            .cubic(control1: p(k, -1), control2: p(1, -k), to: p(1, 0)),
            .close,
        ]
    }

    static let shapeNames: Set<String> = ["path", "polygon", "polyline", "rect", "circle", "ellipse", "line"]

    final class Reader: NSObject, XMLParserDelegate {
        var size: ScreenPoint?
        var shapes: [VectorShape] = []
        /// One style for each open element. The last one is the style of the element that is open now.
        var styles: [Style] = [Style()]
        /// More than zero while the parser is in an element that is not part of the subset.
        var ignoredDepth = 0

        func parser(
            _: XMLParser, didStartElement name: String, namespaceURI _: String?, qualifiedName _: String?,
            attributes: [String: String] = [:]
        ) {
            let style = (styles.last ?? Style()).merged(with: attributes)
            styles.append(style)
            if ignoredDepth > 0 || !(name == "svg" || name == "g" || SVGParser.shapeNames.contains(name)) {
                ignoredDepth += 1
                return
            }
            if name == "svg", size == nil {
                let box = NumberList.parse(attributes["viewBox"] ?? "")
                size = box.count == 4
                    ? ScreenPoint(x: box[2], y: box[3])
                    : ScreenPoint(x: attributes["width"].flatMap(Double.init) ?? 0, y: attributes["height"].flatMap(Double.init) ?? 0)
            }
            if let shape = style.shape(SVGParser.geometry(name, attributes)) { shapes.append(shape) }
        }

        func parser(_: XMLParser, didEndElement _: String, namespaceURI _: String?, qualifiedName _: String?) {
            styles.removeLast()
            if ignoredDepth > 0 { ignoredDepth -= 1 }
        }
    }
}
