import KennerspielKit
import SwiftUI

/// The hall: the games of the player, and the button that makes a new game on the server.
struct HallScreen: View {
    @State var store: HallStore
    let atlas: TileAtlas
    @Environment(AppModel.self) private var app

    var body: some View {
        ZStack {
            Backdrop(atlas: atlas)
            Panel {
                VStack(alignment: .leading, spacing: 14) {
                    HStack {
                        Text(app.isDemo ? "Demo games" : "Your games")
                            .font(Charter.font(28, weight: .bold))
                            .foregroundStyle(Charter.ink)
                        Spacer()
                        Button(app.isDemo ? "Leave the demo" : "Sign out") { app.signOut() }
                            .buttonStyle(PlateButtonStyle())
                    }
                    games
                    if let message = store.message {
                        Text(message)
                            .font(Charter.font(14))
                            .foregroundStyle(Charter.accent)
                    }
                    HStack {
                        Button(store.busy ? "Making the game…" : "New game") {
                            Task {
                                if let lobby = await store.create() { app.place = .lobby(lobby.instanceId) }
                            }
                        }
                        .buttonStyle(PlateButtonStyle(prominent: true))
                        .disabled(store.busy)
                        Spacer()
                        Button("Refresh") { Task { await store.load() } }
                            .buttonStyle(PlateButtonStyle())
                    }
                }
                .frame(maxWidth: 480)
            }
            .padding(24)
        }
        .task { await store.load() }
        .onChange(of: store.unauthorized) { _, refused in
            if refused { app.signOut() }
        }
    }

    @ViewBuilder
    private var games: some View {
        if store.games.isEmpty {
            Text(store.loaded ? "No games yet. Make a new game, or join a game on kennerspiel.com." : "Loading…")
                .font(Charter.font(16))
                .foregroundStyle(Charter.ink.opacity(0.8))
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 12)
        } else {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: 8) {
                    ForEach(store.games) { game in
                        Button {
                            app.place = game.isLobby ? .lobby(game.instanceId) : .game(game.instanceId)
                        } label: {
                            GameRow(game: game)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .frame(maxHeight: 230)
        }
    }
}

private struct GameRow: View {
    let game: GameListing

    var body: some View {
        HStack(spacing: 12) {
            HStack(spacing: -6) {
                ForEach(game.myColors, id: \.self) { SeatShield(seat: $0) }
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(Charter.font(18, weight: .semibold))
                    .foregroundStyle(game.myTurn ? Charter.accent : Charter.ink)
                Text(detail)
                    .font(Charter.font(14))
                    .foregroundStyle(Charter.ink.opacity(0.7))
            }
            Spacer()
            Text("›")
                .font(Charter.font(24, weight: .bold))
                .foregroundStyle(Charter.edge)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(Charter.parchment.opacity(0.6), in: RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(Charter.edge.opacity(0.6), lineWidth: 1))
        .contentShape(Rectangle())
    }

    private var title: String {
        if game.isLobby { return "Lobby: not started" }
        if game.isFinished { return "Finished" }
        return game.myTurn ? "Your turn" : "Waiting for \(game.activeColor?.rawValue ?? "the others")"
    }

    private var detail: String {
        game.isLobby ? "Game \(game.instanceId.prefix(8))" : "\(game.moveCount) moves · game \(game.instanceId.prefix(8))"
    }
}
