import KennerspielKit
import SwiftUI

/// The first screen: the name of the game over a town, and the sign-in.
struct TitleScreen: View {
    let atlas: TileAtlas
    @Environment(AppModel.self) private var app

    var body: some View {
        ZStack {
            Backdrop(atlas: atlas)
            Panel {
                VStack(spacing: 16) {
                    Text("Ora et Labora")
                        .font(Charter.font(44, weight: .bold))
                        .foregroundStyle(Charter.ink)
                    Text("Your games are on kennerspiel.com. This app shows them and sends your moves.")
                        .font(Charter.font(16))
                        .foregroundStyle(Charter.ink.opacity(0.8))
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 360)
                    HStack(spacing: 12) {
                        Button(app.busy ? "Signing in…" : "Sign in") {
                            Task { await app.signIn() }
                        }
                        .buttonStyle(PlateButtonStyle(prominent: true))
                        .disabled(app.busy)
                        if app.demo != nil {
                            Button("Look at a town") { app.enterDemo() }
                                .buttonStyle(PlateButtonStyle())
                        }
                    }
                    if let error = app.error {
                        Text(error)
                            .font(Charter.font(14))
                            .foregroundStyle(Charter.accent)
                            .frame(maxWidth: 360)
                    }
                }
            }
            .padding(24)
        }
    }
}
