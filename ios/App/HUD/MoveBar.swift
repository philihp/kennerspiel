import KennerspielKit
import SwiftUI

/// The move bar. It shows the command that the player composes, and the legal next tokens that the server sent.
/// A token that is a card shows the tile of the card.
struct MoveBar: View {
    let store: GameStore
    let atlas: TileAtlas

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(status)
                    .font(Charter.font(16, weight: .semibold))
                    .foregroundStyle(Charter.ink)
                    .lineLimit(1)
                Spacer()
                if store.snapshot?.myTurn == true, store.draft.isEmpty {
                    Button("Undo") { Task { await store.undo() } }
                        .buttonStyle(PlateButtonStyle())
                }
                if !store.draft.isEmpty {
                    Button("Back") { Task { await store.back() } }
                        .buttonStyle(PlateButtonStyle())
                }
                if store.canSend {
                    Button("Send") { Task { await store.send() } }
                        .buttonStyle(PlateButtonStyle(prominent: true))
                        .disabled(store.sending)
                }
            }
            if !options.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(options, id: \.self) { option in
                            Button {
                                Task { await store.choose(option) }
                            } label: {
                                label(option)
                            }
                            .buttonStyle(PlateButtonStyle())
                        }
                    }
                    .padding(.bottom, 3)
                }
            }
        }
        .padding(12)
        .background(Charter.plate.opacity(0.94), in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Charter.edge, lineWidth: 1.5))
    }

    @ViewBuilder
    private func label(_ option: String) -> some View {
        if case let .card(code) = Completions.kind(of: option, after: store.draft), let entry = atlas.tileset.tile(for: code) {
            HStack(spacing: 6) {
                TileThumb(id: entry.id, atlas: atlas, seat: Tileset.seat(inCode: code) ?? store.tableau?.seat)
                    .frame(width: 40, height: 40)
                Text(entry.name)
            }
        } else {
            Text(option)
        }
    }

    private var status: String {
        guard let snapshot = store.snapshot else { return "Loading…" }
        if snapshot.state?.isFinished == true { return "The game is over" }
        if !store.isHome { return "The estate of \(store.tableau?.seat?.rawValue ?? "a player")" }
        if !store.draft.isEmpty { return store.draft.command }
        return snapshot.myTurn ? "Your turn" : "Waiting for \(snapshot.state?.activeSeat?.rawValue ?? "the others")"
    }

    /// The tokens that are not places in the town. Places have a mark on the land, and a tap chooses them.
    private var options: [String] {
        guard store.isHome else { return [] }
        return store.legal.completions.filter { completion in
            if case .place = Completions.kind(of: completion, after: store.draft) { return false }
            return !completion.isEmpty
        }
    }
}

/// A small picture of a tile: its tall art, from the vector file with the least detail.
struct TileThumb: View {
    let id: String
    let atlas: TileAtlas
    var seat: Seat?

    var body: some View {
        Canvas { context, size in
            guard let art = atlas.art(id, .object, tileWidth: 48, seat: seat) else { return }
            let iso = atlas.iso
            // Show the part of the canvas from the top of a tall tile to the near corner of the diamond.
            let box = CGRect(x: 0, y: iso.anchor.y - 200, width: iso.canvas.x, height: 264)
            let scale = min(size.width / box.width, size.height / box.height)
            var tile = context
            tile.translateBy(x: (size.width - box.width * scale) / 2, y: (size.height - box.height * scale) / 2)
            tile.scaleBy(x: scale, y: scale)
            tile.translateBy(x: -box.minX, y: -box.minY)
            art.draw(in: tile)
        }
    }
}
