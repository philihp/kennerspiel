import KennerspielKit
import SwiftUI

/// The demo town as a picture behind the title, the hall and the lobby. It takes no taps.
struct Backdrop: View {
    let atlas: TileAtlas
    @Environment(AppModel.self) private var app
    @State private var store: GameStore?
    @State private var camera = Camera(centre: ScreenPoint(x: 120, y: -330), tileWidth: 128)
    @State private var follows = false

    var body: some View {
        ZStack {
            Charter.backdrop
            if let store {
                WorldView(store: store, atlas: atlas, camera: $camera, follows: $follows, interactive: false)
            }
            Charter.parchment.opacity(0.35)
        }
        .ignoresSafeArea()
        .task {
            guard store == nil, let demo = app.demo else { return }
            let town = GameStore(instanceId: DemoService.townId, service: demo, tileset: atlas.tileset)
            await town.load()
            store = town
        }
    }
}
