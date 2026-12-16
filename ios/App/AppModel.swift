import Foundation
import KennerspielKit
import Observation

/// The signed-in state. The token is the only thing that the app keeps; the game is on the server.
@MainActor
@Observable
final class AppModel {
    let flow: OAuthFlow
    private(set) var service: GameService?
    var error: String?
    var busy = false

    private let authenticator = WebAuthenticator()

    init(issuer: URL = AppModel.configuredIssuer) {
        let flow = OAuthFlow(issuer: issuer)
        self.flow = flow
        service = Keychain.read(Keychain.tokenKey).map { Self.makeService(flow: flow, token: $0) }
    }

    /// The server comes from Info.plist (KennerspielServer), so that a debug build can use a local server.
    nonisolated static var configuredIssuer: URL {
        (Bundle.main.object(forInfoDictionaryKey: "KennerspielServer") as? String)
            .flatMap(URL.init(string:)) ?? URL(string: "https://kennerspiel.com")!
    }

    static func makeService(flow: OAuthFlow, token: String) -> GameService {
        GameService(client: MCPClient(endpoint: flow.mcpEndpoint, token: token))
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
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func signOut() {
        Keychain.delete(Keychain.tokenKey)
        service = nil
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
