import KennerspielKit
import SwiftUI

/// The first screen: the name of the game over a town, and the sign-in.
struct TitleScreen: View {
    let atlas: TileAtlas
    @Environment(AppModel.self) private var app

    var body: some View {
        @Bindable var app = app
        ZStack {
            Backdrop(atlas: atlas)
            Panel {
                VStack(spacing: 16) {
                    Text("Ora et Labora")
                        .font(Charter.font(44, weight: .bold))
                        .foregroundStyle(Charter.ink)
                    Text("Your games are records in your own atproto account. Sign in with the handle of your account, for example a Bluesky handle.")
                        .font(Charter.font(16))
                        .foregroundStyle(Charter.ink.opacity(0.8))
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: 360)
                    TextField("alice.bsky.social", text: $app.account)
                        .font(Charter.font(18))
                        .foregroundStyle(Charter.ink)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        .textContentType(.username)
                        .submitLabel(.go)
                        .onSubmit { Task { await app.signIn() } }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(Charter.ink.opacity(0.06), in: RoundedRectangle(cornerRadius: 6))
                        .frame(maxWidth: 320)
                    HStack(spacing: 12) {
                        Button(app.busy ? "Signing in…" : "Sign in") {
                            Task { await app.signIn() }
                        }
                        .buttonStyle(PlateButtonStyle(prominent: true))
                        .disabled(app.busy || app.account.trimmingCharacters(in: .whitespaces).isEmpty)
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
