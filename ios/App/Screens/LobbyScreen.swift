import KennerspielKit
import SwiftUI

/// The lobby of a game that did not start: take a seat, and start when all the seats are taken.
/// Each change is a record in the account of the player. The mode is in the first record of the game.
struct LobbyScreen: View {
    @State var store: LobbyStore
    let atlas: TileAtlas
    @Environment(AppModel.self) private var app

    var body: some View {
        ZStack {
            Backdrop(atlas: atlas)
            Panel {
                VStack(alignment: .leading, spacing: 14) {
                    HStack {
                        Text("New game")
                            .font(Charter.font(28, weight: .bold))
                            .foregroundStyle(Charter.ink)
                        Spacer()
                        Button("Back") { app.place = .hall }
                            .buttonStyle(PlateButtonStyle())
                    }
                    if let lobby = store.lobby {
                        seats(lobby)
                        modes(lobby)
                        footer(lobby)
                    } else {
                        Text(store.message ?? "Loading…")
                            .font(Charter.font(16))
                            .foregroundStyle(Charter.ink.opacity(0.8))
                    }
                }
                .frame(maxWidth: 520)
            }
            .padding(24)
        }
        .task { await store.watch() }
        .onChange(of: store.started) { _, started in
            if started { app.place = .game(store.instanceId) }
        }
    }

    private func heading(_ text: String) -> some View {
        Text(text)
            .font(Charter.font(15, weight: .semibold))
            .foregroundStyle(Charter.ink.opacity(0.7))
    }

    private func seats(_ lobby: Lobby) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            heading(store.seatsLeft == 0 ? "All the seats are taken." : "Seats: \(store.seatsLeft) free. Tap a free seat to take it.")
            HStack(spacing: 10) {
                ForEach(Seat.allCases, id: \.self) { seat in
                    let taken = lobby.seat(seat)
                    Button {
                        Task { await store.tapped(seat) }
                    } label: {
                        VStack(spacing: 4) {
                            SeatShield(seat: seat, size: 34)
                                .opacity(taken == nil ? 0.35 : 1)
                            Text(taken.map { $0.isMe ? "You" : "Taken" } ?? (lobby.freeColors.contains(seat) ? "Free" : "–"))
                                .font(Charter.font(14, weight: .semibold))
                                .foregroundStyle(Charter.ink)
                        }
                        .frame(width: 64)
                        .padding(.vertical, 8)
                        .background(Charter.parchment.opacity(0.6), in: RoundedRectangle(cornerRadius: 10))
                        .overlay(
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(taken?.isMe == true ? Charter.accent : Charter.edge.opacity(0.6), lineWidth: taken?.isMe == true ? 3 : 1)
                        )
                    }
                    .buttonStyle(.plain)
                    .disabled(store.busy || !lobby.freeColors.contains(seat))
                }
            }
        }
    }

    private func modes(_ lobby: Lobby) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            heading("Mode")
            Text("\(lobby.setup.title(players: lobby.config?.players ?? lobby.seats.count)), \(lobby.config?.players ?? lobby.seats.count) players")
                .font(Charter.font(17, weight: .semibold))
                .foregroundStyle(Charter.ink)
        }
    }

    private func footer(_ lobby: Lobby) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let message = store.message {
                Text(message)
                    .font(Charter.font(14))
                    .foregroundStyle(Charter.accent)
            }
            HStack {
                Button(store.busy ? "One moment…" : "Start") {
                    Task { await store.start() }
                }
                .buttonStyle(PlateButtonStyle(prominent: true))
                .disabled(store.busy || !lobby.canStart)
                Spacer()
                // The page of the game on the website. The other players take their seats there, or in this app.
                if !app.isDemo, let link = app.client.page(of: lobby.instanceId) {
                    ShareLink(item: link) { Text("Invite") }
                        .buttonStyle(PlateButtonStyle())
                }
            }
        }
    }
}

/// Puts its views in rows, and starts a new row when a row is full.
struct FlowRow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout ()) -> CGSize {
        let rows = arrange(subviews, width: proposal.width ?? .infinity)
        return CGSize(
            width: rows.map(\.width).max() ?? 0,
            height: rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(rows.count - 1, 0))
        )
    }

    func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout ()) {
        var y = bounds.minY
        arrange(subviews, width: bounds.width).forEach { row in
            var x = bounds.minX
            row.items.forEach { index in
                let size = subviews[index].sizeThatFits(.unspecified)
                subviews[index].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row {
        var items: [Int] = []
        var width: CGFloat = 0
        var height: CGFloat = 0
    }

    private func arrange(_ subviews: Subviews, width: CGFloat) -> [Row] {
        subviews.indices.reduce(into: [Row()]) { rows, index in
            let size = subviews[index].sizeThatFits(.unspecified)
            let last = rows[rows.count - 1]
            let next = last.items.isEmpty ? size.width : last.width + spacing + size.width
            if next > width, !last.items.isEmpty {
                rows.append(Row(items: [index], width: size.width, height: size.height))
            } else {
                rows[rows.count - 1] = Row(items: last.items + [index], width: next, height: max(last.height, size.height))
            }
        }
    }
}
