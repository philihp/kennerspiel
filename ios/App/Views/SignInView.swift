import SwiftUI

struct SignInView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        ZStack {
            Charter.parchment.ignoresSafeArea()
            VStack(spacing: 24) {
                Text("Ora et Labora")
                    .font(Charter.font(44, weight: .bold))
                    .foregroundStyle(Charter.ink)
                Text("Sign in with your Kennerspiel account. The games stay on the server; this app shows them and sends your moves.")
                    .font(Charter.font(17))
                    .foregroundStyle(Charter.ink.opacity(0.8))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)
                Button(app.busy ? "Signing in…" : "Sign in") {
                    Task { await app.signIn() }
                }
                .buttonStyle(PlateButtonStyle(prominent: true))
                .disabled(app.busy)
                if let error = app.error {
                    Text(error)
                        .font(Charter.font(14))
                        .foregroundStyle(Charter.accent)
                        .padding(.horizontal, 32)
                }
            }
        }
    }
}
