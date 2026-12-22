import KennerspielKit
import SwiftUI

@main
struct KennerspielApp: App {
    @State private var app = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .preferredColorScheme(.light)
                .statusBarHidden()
                .persistentSystemOverlays(.hidden)
        }
    }
}

/// The app has no navigation bars and no lists of the system. Each screen fills the display, as in a video game.
struct RootView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        ZStack {
            Charter.backdrop.ignoresSafeArea()
            if let atlas = app.atlas {
                screen(atlas: atlas)
            } else {
                Text("The tiles are not in the app bundle. Run `node src/build.js` in ios/tiles, and build the app again.")
                    .font(Charter.font(17))
                    .foregroundStyle(Charter.ink)
                    .padding(32)
            }
        }
    }

    @ViewBuilder
    private func screen(atlas: TileAtlas) -> some View {
        if let service = app.service {
            switch app.place {
            case .hall:
                HallScreen(store: HallStore(service: service), atlas: atlas)
            case let .lobby(id):
                LobbyScreen(store: LobbyStore(instanceId: id, service: service), atlas: atlas)
                    .id(id)
            case let .game(id):
                GameScreen(store: GameStore(instanceId: id, service: service, tileset: atlas.tileset), atlas: atlas)
                    .id(id)
            }
        } else {
            TitleScreen(atlas: atlas)
        }
    }
}
