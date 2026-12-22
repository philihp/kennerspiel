import Foundation

/// The ink map of the Charter look. Land that the player cannot use is a drawing in ink on parchment.
/// It is a colour filter in the engine. It is not different art.
public enum InkMap {
    public static let ink = RGB(hex: 0x6F5B45)
    public static let parchment = RGB(hex: 0xE6D9B5)

    /// The colour of a fill on the ink map: a dark colour becomes ink, a light colour becomes parchment.
    public static func filtered(_ color: RGB) -> RGB {
        ink.mixed(with: parchment, 0.45 + 0.55 * smooth(color.luminance))
    }

    /// The colour of a line on the ink map.
    public static func line(_ color: RGB) -> RGB {
        ink.mixed(with: parchment, 0.25 * smooth(color.luminance))
    }

    static func smooth(_ t: Double) -> Double {
        let x = min(max(t, 0), 1)
        return x * x * (3 - 2 * x)
    }
}
