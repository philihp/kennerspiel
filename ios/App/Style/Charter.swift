import KennerspielKit
import SwiftUI

/// The Charter map look: land that you cannot use is an ink map; a permit seals it and gives it colour.
/// Buttons have the Meadow colours.
enum Charter {
    static let parchment = Color(hex: 0xE4D6B0)
    static let backdrop = Color(hex: 0xC2B792)
    static let ink = Color(hex: 0x4A372A)
    static let plate = Color(hex: 0xF4E8C8)
    static let edge = Color(hex: 0x75594A)
    static let accent = Color(hex: 0xB4432F)
    static let lamp = Color(hex: 0xFFD98A)

    static let inkHex: UInt32 = 0x4A372A

    static func terrainHex(_ terrain: Terrain) -> UInt32 {
        switch terrain {
        case .plains: 0xB5C77A
        case .hillside: 0x9DB567
        case .coast: 0xE0CF98
        case .water: 0x7FA9B5
        case .mountain: 0xA39A8C
        case .belowMountain: 0x8C8377
        }
    }

    static func seatHex(_ seat: Seat?) -> UInt32 {
        switch seat {
        case .red: 0xB4432F
        case .green: 0x5D8A3C
        case .blue: 0x3F6B9A
        case .white: 0xEFE9DC
        case nil: 0x6B4A33
        }
    }

    static func fill(_ terrain: Terrain) -> Color { Color(hex: terrainHex(terrain)) }
    static func side(_ terrain: Terrain) -> Color { Color(hex: mix(terrainHex(terrain), inkHex, 0.35)) }
    static func seat(_ seat: Seat?) -> Color { Color(hex: seatHex(seat)) }
    static func hood(_ seat: Seat?) -> Color { Color(hex: mix(seatHex(seat), inkHex, 0.3)) }

    /// Mixes two colours: t = 0 is a, t = 1 is b.
    static func mix(_ a: UInt32, _ b: UInt32, _ t: Double) -> UInt32 {
        [16, 8, 0].reduce(UInt32(0)) { accum, shift in
            let ca = Double((a >> shift) & 0xFF)
            let cb = Double((b >> shift) & 0xFF)
            return accum | (UInt32((ca + (cb - ca) * t).rounded()) << shift)
        }
    }

    /// The seat of a clergy code: "LB1R" and "PRIR" are red.
    static func seat(ofClergy code: String) -> Seat? {
        code.last.flatMap { Seat(engine: String($0)) }
    }

    static func font(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        .custom("Alegreya", size: size).weight(weight)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

extension ScreenPoint {
    var cg: CGPoint { CGPoint(x: x, y: y) }
}

/// A Meadow button: plate, ink, edge.
struct PlateButtonStyle: ButtonStyle {
    var prominent = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Charter.font(17, weight: .semibold))
            .foregroundStyle(prominent ? Charter.plate : Charter.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(prominent ? Charter.accent : Charter.plate, in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Charter.edge, lineWidth: 1.5))
            .shadow(color: Charter.ink.opacity(0.25), radius: 0, x: 0, y: configuration.isPressed ? 0 : 2)
            .offset(y: configuration.isPressed ? 2 : 0)
    }
}
