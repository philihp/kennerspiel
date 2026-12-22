import KennerspielKit
import SwiftUI

/// The game screen: the town fills the screen, with no system chrome. Plates float over it.
struct GameScreen: View {
    @State var store: GameStore
    let atlas: TileAtlas
    @Environment(AppModel.self) private var app
    @State private var camera = Camera()
    @State private var follows = true

    var body: some View {
        ZStack {
            WorldView(store: store, atlas: atlas, camera: $camera, follows: $follows)
                .ignoresSafeArea()
            VStack(spacing: 0) {
                HStack(alignment: .top, spacing: 8) {
                    Button("‹") { app.place = .hall }
                        .buttonStyle(PlateButtonStyle())
                    ResourceStrip(store: store)
                    Spacer(minLength: 0)
                    SeatFlags(store: store) { seat in
                        store.view(seat)
                        lookAtEstate()
                    }
                    Button(zoomTitle) { camera = camera.nextStep() }
                        .buttonStyle(PlateButtonStyle())
                }
                .padding(.horizontal, 12)
                .padding(.top, 8)
                Spacer()
                MoveBar(store: store, atlas: atlas)
                    .padding(12)
            }
            if let message = store.message {
                Notice(text: message) { store.message = nil }
            }
        }
        .task {
            await store.load()
            if store.snapshot?.hasStarted == false { app.place = .lobby(store.instanceId) }
        }
        .task { await store.follow() }
    }

    private var zoomTitle: String {
        switch camera.snapped().tileWidth {
        case ..<100: "Far"
        case ..<200: "Mid"
        default: "Near"
        }
    }

    /// The monk is on the estate of this player only. For a different estate, the camera looks at its middle.
    private func lookAtEstate() {
        follows = store.isHome
        guard !store.isHome, !store.cells.isEmpty else { return }
        let rows = store.cells.map(\.point.row)
        let middle = GridPoint(x: 2, y: Double((rows.min() ?? 0) + (rows.max() ?? 0)) / 2)
        camera = camera.looking(at: atlas.iso.world(middle))
    }
}

/// A message of the server on a plate, for example why it refused a move.
struct Notice: View {
    let text: String
    let dismiss: () -> Void

    var body: some View {
        ZStack {
            Charter.ink.opacity(0.25).ignoresSafeArea()
                .onTapGesture(perform: dismiss)
            Panel {
                VStack(spacing: 14) {
                    Text(text)
                        .font(Charter.font(17))
                        .foregroundStyle(Charter.ink)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 380)
                    Button("OK", action: dismiss)
                        .buttonStyle(PlateButtonStyle(prominent: true))
                }
            }
            .padding(24)
        }
    }
}
