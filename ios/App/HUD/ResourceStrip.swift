import KennerspielKit
import SwiftUI

/// The round and the goods of the estate on the screen, as small plates.
struct ResourceStrip: View {
    let store: GameStore

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                if let frame = store.snapshot?.state?.frame {
                    plate("Round \(frame.round)")
                }
                ForEach(store.tableau?.stock ?? []) { entry in
                    plate("\(entry.name) \(entry.count)")
                }
            }
        }
    }

    private func plate(_ text: String) -> some View {
        Text(text)
            .font(Charter.font(14, weight: .semibold))
            .foregroundStyle(Charter.ink)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(Charter.plate.opacity(0.92), in: Capsule())
            .overlay(Capsule().stroke(Charter.edge, lineWidth: 1))
    }
}

/// One shield for each player. A tap shows the estate of that player. The active player has a mark.
struct SeatFlags: View {
    let store: GameStore
    let choose: (Seat) -> Void

    var body: some View {
        HStack(spacing: 6) {
            ForEach(store.seats, id: \.self) { seat in
                Button {
                    choose(seat)
                } label: {
                    SeatShield(seat: seat, size: 24)
                        .padding(5)
                        .background(Charter.plate.opacity(0.92), in: RoundedRectangle(cornerRadius: 8))
                        .overlay(
                            RoundedRectangle(cornerRadius: 8)
                                .stroke(seat == store.tableau?.seat ? Charter.accent : Charter.edge, lineWidth: seat == store.tableau?.seat ? 3 : 1)
                        )
                        .overlay(alignment: .bottom) {
                            if seat == store.snapshot?.state?.activeSeat {
                                Circle().fill(Charter.accent).frame(width: 7, height: 7).offset(y: 4)
                            }
                        }
                }
                .buttonStyle(.plain)
            }
        }
    }
}
