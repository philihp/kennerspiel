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
/// The token is the only thing that the app keeps; the games are on the server.
@MainActor
@Observable
final class AppModel {
    let flow: OAuthFlow
    /// The tiles of the bundle. The town cannot show without them.
    let atlas: TileAtlas?
    /// A town with no server, for the picture behind the title and for the `-demo` argument.
    let demo: DemoService?

    private(set) var service: (any GameServing)?
    private(set) var isDemo = false
    var place: Place = .hall
    var error: String?
    var busy = false

    private let authenticator = WebAuthenticator()

    init(issuer: URL = AppModel.configuredIssuer, arguments: [String] = ProcessInfo.processInfo.arguments) {
        let flow = OAuthFlow(issuer: issuer)
        self.flow = flow
        atlas = TileAtlas.bundled()
        demo = Bundle.main.url(forResource: "showcase", withExtension: "json")
            .flatMap { try? Data(contentsOf: $0) }
            .flatMap { try? DemoService(json: $0) }
        if arguments.contains("-demo") {
            enterDemo()
            place = Self.place(from: arguments) ?? .hall
        } else {
            service = Keychain.read(Keychain.tokenKey).map { Self.makeService(flow: flow, token: $0) as any GameServing }
        }
    }

    /// The server comes from Info.plist (KennerspielServer), so that a debug build can use a local server.
    nonisolated static var configuredIssuer: URL {
        (Bundle.main.object(forInfoDictionaryKey: "KennerspielServer") as? String)
            .flatMap(URL.init(string:)) ?? URL(string: "https://kennerspiel.com")!
    }

    static func makeService(flow: OAuthFlow, token: String) -> GameService {
        GameService(client: MCPClient(endpoint: flow.mcpEndpoint, token: token))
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

    func signIn() async {
        busy = true
        defer { busy = false }
        do {
            let clientId = try await registeredClientId()
            let verifier = PKCE.verifier(randomBytes: PKCE.randomBytes())
            let state = PKCE.verifier(randomBytes: PKCE.randomBytes(count: 16))
            let url = flow.authorizeURL(clientId: clientId, challenge: PKCE.challenge(for: verifier), state: state)
            let callback = try await authenticator.authenticate(url: url, callbackScheme: flow.callbackScheme)
            let code = try OAuthFlow.code(from: callback, expectedState: state)
            let token = try await post(flow.tokenRequest(clientId: clientId, code: code, verifier: verifier), as: OAuthFlow.Token.self)
            Keychain.write(token.accessToken, for: Keychain.tokenKey)
            service = Self.makeService(flow: flow, token: token.accessToken)
            isDemo = false
            place = .hall
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func signOut() {
        if !isDemo { Keychain.delete(Keychain.tokenKey) }
        service = nil
        isDemo = false
        place = .hall
    }

    /// Opens the app with the demo town and no server.
    func enterDemo() {
        guard let demo else { return }
        service = demo
        isDemo = true
        place = .hall
    }

    /// The app registers itself one time, and keeps the client id.
    private func registeredClientId() async throws -> String {
        if let known = Keychain.read(Keychain.clientKey) { return known }
        let registration = try await post(flow.registrationRequest(), as: OAuthFlow.Registration.self)
        Keychain.write(registration.clientId, for: Keychain.clientKey)
        return registration.clientId
    }

    private func post<T: Decodable>(_ request: URLRequest, as type: T.Type) async throws -> T {
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200 ..< 300).contains(http.statusCode) else {
            throw OAuthError.refused(String(data: data, encoding: .utf8) ?? "HTTP error")
        }
        return try JSONDecoder().decode(type, from: data)
    }
}
