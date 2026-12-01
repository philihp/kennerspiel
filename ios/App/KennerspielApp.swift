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
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        if let service = app.service {
            GameListView(service: service)
        } else {
            SignInView()
        }
    }
}
