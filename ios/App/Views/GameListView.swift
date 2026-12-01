import KennerspielKit
import SwiftUI

struct GameListView: View {
    @Environment(AppModel.self) private var app
    let service: GameService

    @State private var games: [GameListing] = []
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ZStack {
                Charter.parchment.ignoresSafeArea()
                List(games) { game in
                    NavigationLink(value: game.instanceId) { GameRow(game: game) }
                        .listRowBackground(Charter.plate)
                }
                .scrollContentBackground(.hidden)
                .overlay {
                    if games.isEmpty {
                        Text(error ?? "No games yet. Join a game on kennerspiel.com, and it shows here.")
                            .font(Charter.font(17))
                            .foregroundStyle(Charter.ink)
                            .multilineTextAlignment(.center)
                            .padding(32)
                    }
                }
            }
            .navigationTitle("Your games")
            .navigationDestination(for: String.self) { id in
                GameView(model: GameModel(instanceId: id, service: service))
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Sign out") { app.signOut() }
                }
            }
            .refreshable { await reload() }
            .task { await reload() }
        }
        .tint(Charter.accent)
    }

    private func reload() async {
        do {
            games = try await service.listMyGames()
            error = nil
        } catch MCPError.unauthorized {
            app.signOut()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct GameRow: View {
    let game: GameListing

    var body: some View {
        HStack(spacing: 12) {
            Circle()
                .fill(Charter.seat(game.myColors.first))
                .frame(width: 18, height: 18)
                .overlay(Circle().stroke(Charter.edge))
            VStack(alignment: .leading, spacing: 2) {
                Text(game.myTurn ? "Your turn" : game.status.capitalized)
                    .font(Charter.font(18, weight: .semibold))
                    .foregroundStyle(game.myTurn ? Charter.accent : Charter.ink)
                Text("\(game.moveCount) moves · \(game.instanceId.prefix(8))")
                    .font(Charter.font(14))
                    .foregroundStyle(Charter.ink.opacity(0.7))
            }
        }
    }
}
