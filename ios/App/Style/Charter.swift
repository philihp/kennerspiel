import KennerspielKit
import SwiftUI
import UIKit

/// The Charter map look: land that you cannot use is an ink map; a permit seals it and gives it colour.
/// Buttons have the Meadow colours.
enum Charter {
    static let parchment = Color(hex: 0xE4D6B0)
    static let backdrop = Color(hex: 0xD9CCA4)
    static let ink = Color(hex: 0x4A372A)
    static let plate = Color(hex: 0xF4E8C8)
    static let edge = Color(hex: 0x75594A)
    static let accent = Color(hex: 0xB4432F)
    static let lamp = Color(hex: 0xFFD98A)

    static func seatRGB(_ seat: Seat?) -> RGB {
        switch seat {
        case .red: RGB(hex: 0xB4432F)
        case .green: RGB(hex: 0x4E8A46)
        case .blue: RGB(hex: 0x3F6B9A)
        case .white: RGB(hex: 0xEFE9DC)
        case nil: RGB(hex: 0x6B4A33)
        }
    }

    static func seat(_ seat: Seat?) -> Color { Color(seatRGB(seat)) }
    static func hood(_ seat: Seat?) -> Color { Color(seatRGB(seat).mixed(with: RGB(hex: 0x4A372A), 0.3)) }

    /// Alegreya, if the bundle has it. If not, the serif font of the system.
    static func font(_ size: CGFloat, weight: Font.Weight = .regular) -> Font {
        hasAlegreya ? .custom("Alegreya", size: size).weight(weight) : .system(size: size, weight: weight, design: .serif)
    }

    private static let hasAlegreya = UIFont(name: "Alegreya", size: 12) != nil
}

extension Color {
    init(hex: UInt32) {
        self.init(RGB(hex: hex))
    }

    init(_ rgb: RGB) {
        self.init(red: rgb.red, green: rgb.green, blue: rgb.blue)
    }
}

extension ScreenPoint {
    var cg: CGPoint { CGPoint(x: x, y: y) }

    init(_ point: CGPoint) {
        self.init(x: point.x, y: point.y)
    }

    init(_ size: CGSize) {
        self.init(x: size.width, y: size.height)
    }
}

extension ScreenRect {
    var cg: CGRect { CGRect(x: x, y: y, width: width, height: height) }
}

/// A Meadow button: plate, ink, edge. It looks like a part of the game, not like a control of the system.
struct PlateButtonStyle: ButtonStyle {
    var prominent = false
    var selected = false

    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Charter.font(17, weight: .semibold))
            .foregroundStyle(prominent ? Charter.plate : Charter.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            // Put the shadow on the plate only. A shadow on the full view also copies the text.
            .background(
                RoundedRectangle(cornerRadius: 10)
                    .fill(prominent ? Charter.accent : Charter.plate)
                    .shadow(color: Charter.ink.opacity(0.25), radius: 0, x: 0, y: configuration.isPressed ? 0 : 2)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(selected ? Charter.accent : Charter.edge, lineWidth: selected ? 3 : 1.5)
            )
            .offset(y: configuration.isPressed ? 2 : 0)
            .opacity(isEnabled ? 1 : 0.45)
    }
}

/// A sheet of parchment that floats over the town.
struct Panel<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(20)
            // Put the shadow on the sheet only. A shadow on the full view also copies the text.
            .background(
                RoundedRectangle(cornerRadius: 18)
                    .fill(Charter.plate.opacity(0.96))
                    .shadow(color: Charter.ink.opacity(0.3), radius: 0, x: 0, y: 4)
            )
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(Charter.edge, lineWidth: 2))
    }
}

/// A shield in the colour of a seat.
struct SeatShield: View {
    let seat: Seat?
    var size: CGFloat = 22

    var body: some View {
        ShieldShape()
            .fill(Charter.seat(seat))
            .overlay(ShieldShape().stroke(Charter.ink, lineWidth: 1.5))
            .frame(width: size, height: size * 1.15)
    }
}

struct ShieldShape: Shape {
    func path(in rect: CGRect) -> Path {
        Path { path in
            path.move(to: CGPoint(x: rect.minX, y: rect.minY))
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
            path.addQuadCurve(to: CGPoint(x: rect.midX, y: rect.maxY), control: CGPoint(x: rect.maxX, y: rect.maxY * 0.92))
            path.addQuadCurve(to: CGPoint(x: rect.minX, y: rect.midY), control: CGPoint(x: rect.minX, y: rect.maxY * 0.92))
            path.closeSubpath()
        }
    }
}
