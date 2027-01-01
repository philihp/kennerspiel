import KennerspielKit
import SwiftUI

/// The hall: the games of the player, and the making of a new game. A new game is a record in the account of
/// the player. The number of players and the mode are in that record, thus the player chooses them here.
struct HallScreen: View {
    @State var store: HallStore
    let atlas: TileAtlas
    @Environment(AppModel.self) private var app
    @State private var players = 2
    @State private var setup = LobbySetup()
    @State private var link = ""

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
                    if let name = app.accountName {
                        Text(name)
                            .font(Charter.font(14))
                            .foregroundStyle(Charter.ink.opacity(0.7))
                    }
                    games
                    if !app.isDemo { invite }
                    newGame
                    if let message = store.message {
                        Text(message)
                            .font(Charter.font(14))
                            .foregroundStyle(Charter.accent)
                    }
                    HStack {
                        Button(store.busy ? "Making the game…" : "New game") {
                            Task {
                                if let lobby = await store.create(players: players, setup: setup) {
                                    app.place = .lobby(lobby.instanceId)
                                }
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

    /// A different player made the game and sent its link. The lobby of that game has the free seats.
    private var invite: some View {
        HStack(spacing: 8) {
            TextField("Link of a game from a different player", text: $link)
                .font(Charter.font(15))
                .foregroundStyle(Charter.ink)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.URL)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(Charter.ink.opacity(0.06), in: RoundedRectangle(cornerRadius: 6))
            Button("Open") { Task { await openLink() } }
                .buttonStyle(PlateButtonStyle())
                .disabled(store.busy || link.trimmingCharacters(in: .whitespaces).isEmpty)
        }
    }

    private func openLink() async {
        guard let uri = app.client.record(fromLink: link) else {
            store.message = "That is not the link of a game."
            return
        }
        guard let game = await store.open(uri) else { return }
        link = ""
        app.place = game.hasStarted ? .game(game.instanceId) : .lobby(game.instanceId)
    }

    /// The number of players and the mode of the next new game.
    private var newGame: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Text("Players")
                    .font(Charter.font(15, weight: .semibold))
                    .foregroundStyle(Charter.ink.opacity(0.7))
                ForEach(1 ... 4, id: \.self) { count in
                    Button(String(count)) {
                        players = count
                        setup = LobbySetup.choices(players: count).first { $0 == setup } ?? LobbySetup()
                    }
                    .buttonStyle(PlateButtonStyle(selected: count == players))
                }
            }
            FlowRow(spacing: 8) {
                ForEach(LobbySetup.choices(players: players), id: \.self) { choice in
                    Button(choice.title(players: players)) { setup = choice }
                        .buttonStyle(PlateButtonStyle(selected: choice == setup))
                }
            }
        }
        .disabled(store.busy)
    }

    @ViewBuilder
    private var games: some View {
        if store.games.isEmpty {
            Text(store.loaded ? "No games yet. Make a new game, or take a seat in a game on the website." : "Loading…")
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
            .frame(maxHeight: 120)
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
        // The id of a game is the address of its first record. The last part of the address is short.
        let key = RecordRef.key(of: game.instanceId).prefix(13)
        return game.isLobby ? "Game \(key)" : "\(game.moveCount) moves · game \(key)"
    }
}
