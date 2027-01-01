import Foundation
import KennerspielKit
import Observation

/// Where the player is in the app.
enum Place: Equatable {
    case hall
    case lobby(String)
    case game(String)
}

/// The session: the sign-in, the service, and the place of the player in the app.
/// The app keeps only the session of the account. The games are records in the data stores of the players.
@MainActor
@Observable
final class AppModel {
    /// The app as an OAuth client of atproto, and the website that has the game engine.
    let client: ATClient
    /// The tiles of the bundle. The town cannot show without them.
    let atlas: TileAtlas?
    /// A town with no server, for the picture behind the title and for the `-demo` argument.
    let demo: DemoService?

    private(set) var service: (any GameServing)?
    private(set) var isDemo = false
    /// The account that is signed in.
    private(set) var identity: ATIdentity?
    /// The handle that the player writes on the title screen, for example alice.bsky.social.
    var account: String = UserDefaults.standard.string(forKey: AppModel.accountKey) ?? ""
    var place: Place = .hall
    var error: String?
    var busy = false

    private let authenticator = WebAuthenticator()
    static let accountKey = "account"

    init(site: URL = AppModel.configuredSite, arguments: [String] = ProcessInfo.processInfo.arguments) {
        client = ATClient(site: site)
        atlas = TileAtlas.bundled()
        demo = Bundle.main.url(forResource: "showcase", withExtension: "json")
            .flatMap { try? Data(contentsOf: $0) }
            .flatMap { try? DemoService(json: $0) }
        if arguments.contains("-demo") {
            enterDemo()
            place = Self.place(from: arguments) ?? .hall
        } else if let saved = Keychain.readSession() {
            open(saved, sender: ProofSender(key: saved.key, transport: URLSessionTransport()))
        }
    }

    /// The website comes from Info.plist (KennerspielServer), so that a debug build can use a different website.
    nonisolated static var configuredSite: URL {
        (Bundle.main.object(forInfoDictionaryKey: "KennerspielServer") as? String)
            .flatMap(URL.init(string:)) ?? URL(string: "https://kennerspiel.com")!
    }

    /// `-demo -screen game` opens the demo town at once. The screenshots of the project use this.
    static func place(from arguments: [String]) -> Place? {
        guard let index = arguments.firstIndex(of: "-screen"), arguments.indices.contains(index + 1) else { return nil }
        switch arguments[index + 1] {
        case "game": return .game(DemoService.townId)
        case "lobby": return .lobby(DemoService.firstLobbyId)
        default: return .hall
        }
    }

    /// The name of the account on the screen: its handle, else its DID.
    var accountName: String? { identity.map { $0.handle ?? $0.did } }

    /// Makes the service of a session. The session saves itself each time that it gets new tokens.
    private func open(_ state: ATSessionState, sender: ProofSender) {
        let session = ATSession(state: state, client: client, sender: sender, onChange: { changed in
            if let changed { Keychain.write(session: changed) } else { Keychain.delete(Keychain.sessionKey) }
        })
        identity = state.identity
        service = PDSGameService(client: client, session: session)
        isDemo = false
    }

    /// The sign-in is on the page of the server of the account. The app gets tokens that let it write game
    /// records and move records, and nothing else.
    func signIn() async {
        busy = true
        defer { busy = false }
        do {
            let signIn = ATSignIn(client: client)
            let pending = try await signIn.begin(account: account)
            let callback = try await authenticator.authenticate(url: pending.url, callbackScheme: client.callbackScheme)
            let (state, sender) = try await signIn.finish(pending, callback: callback)
            Keychain.write(session: state)
            UserDefaults.standard.set(state.identity.handle ?? account, forKey: Self.accountKey)
            open(state, sender: sender)
            place = .hall
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func signOut() {
        if !isDemo { Keychain.delete(Keychain.sessionKey) }
        service = nil
        identity = nil
        isDemo = false
        place = .hall
    }

    /// Opens the app with the demo town and no server.
    func enterDemo() {
        guard let demo else { return }
        service = demo
        identity = nil
        isDemo = true
        place = .hall
    }
}
