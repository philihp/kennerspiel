import KennerspielKit
import SwiftUI

/// The game screen: the town fills the screen, with no system chrome. Plates float over it.
struct GameView: View {
    @State var model: GameModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ZStack {
            TownView(model: model)
                .ignoresSafeArea()
            VStack(spacing: 0) {
                HStack(alignment: .top) {
                    Button { dismiss() } label: { Image(systemName: "chevron.left") }
                        .buttonStyle(PlateButtonStyle())
                    ResourceStrip(model: model)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 12)
                Spacer()
                MoveBar(model: model)
                    .padding(12)
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .statusBarHidden()
        .task { await model.load() }
        .task { await model.follow() }
        .alert(
            "The server refused this",
            isPresented: Binding(get: { model.message != nil }, set: { if !$0 { model.message = nil } }),
            actions: { Button("OK") { model.message = nil } },
            message: { Text(model.message ?? "") }
        )
    }
}

struct ResourceStrip: View {
    let model: GameModel

    var body: some View {
        let resources = (model.tableau?.resources ?? [:]).filter { $0.value > 0 }.sorted { $0.key < $1.key }
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                if let frame = model.snapshot?.state?.frame {
                    plate("Round \(frame.round)")
                }
                ForEach(resources, id: \.key) { entry in
                    plate("\(entry.key) \(entry.value)")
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

/// The move bar. It shows the draft command and the legal next tokens that the server sent.
struct MoveBar: View {
    let model: GameModel

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(status)
                    .font(Charter.font(16, weight: .semibold))
                    .foregroundStyle(Charter.ink)
                    .lineLimit(1)
                Spacer()
                if !model.draft.isEmpty {
                    Button("Back") { Task { await model.back() } }
                        .buttonStyle(PlateButtonStyle())
                }
                if model.canSend {
                    Button("Send") { Task { await model.send() } }
                        .buttonStyle(PlateButtonStyle(prominent: true))
                        .disabled(model.sending)
                }
            }
            if !options.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(options, id: \.self) { option in
                            Button(option) { Task { await model.choose(option) } }
                                .buttonStyle(PlateButtonStyle())
                        }
                    }
                }
            }
        }
        .padding(12)
        .background(Charter.plate.opacity(0.94), in: RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(Charter.edge, lineWidth: 1.5))
        .contextMenu {
            Button("Undo my last move") { Task { await model.undo() } }
        }
    }

    private var status: String {
        guard let snapshot = model.snapshot else { return "Loading…" }
        if snapshot.state?.isFinished == true { return "The game is over" }
        if !model.draft.isEmpty { return model.draft.command }
        return snapshot.myTurn ? "Your turn" : "Waiting for \(snapshot.state?.activeSeat?.rawValue ?? "the others")"
    }

    /// The tokens that are not places in the town. Places are marked on the land, and a tap chooses them.
    private var options: [String] {
        model.legal.completions.filter { completion in
            if case .place = Completions.kind(of: completion, after: model.draft) { return false }
            return !completion.isEmpty
        }
    }
}
