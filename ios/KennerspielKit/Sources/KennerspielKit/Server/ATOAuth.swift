import CryptoKit
import Foundation

/// The app as an OAuth client of atproto. The id of the client is the URL of a file on the website that
/// describes it (`/at/ios-client-metadata.json`). The PDS of the player reads that file.
public struct ATClient: Equatable, Sendable {
    /// The website: it has the description of the client, and the game engine.
    public let site: URL

    public init(site: URL) {
        self.site = site
    }

    /// The app can create game records and move records, and nothing else: no posts, no follows, no messages.
    public static let scope =
        "atproto repo:com.kennerspiel.ora.game?action=create repo:com.kennerspiel.ora.move?action=create"

    public var clientId: String { Wire.url(site, path: "/at/ios-client-metadata.json").absoluteString }

    /// atproto wants the scheme of the callback to be the host of the client id, with its parts in reverse.
    public var callbackScheme: String {
        (site.host ?? "").split(separator: ".").reversed().joined(separator: ".")
    }

    public var redirectURI: String { "\(callbackScheme):/oauth" }

    /// The page of a game record on the website. A player sends it to the other players.
    public func page(of uri: String) -> URL? {
        guard uri.hasPrefix("at://") else { return nil }
        return URL(string: "\(Wire.url(site, path: "/at/").absoluteString)\(uri.dropFirst("at://".count))")
    }

    /// The address of a record, from the link of its page on the website or from the address itself.
    public func record(fromLink text: String) -> String? {
        let pages = Wire.url(site, path: "/at/").absoluteString
        let link = text.trimmingCharacters(in: .whitespacesAndNewlines).prefix { $0 != "?" && $0 != "#" }
        let plain = String(link).removingPercentEncoding ?? String(link)
        let uri = plain.hasPrefix(pages) ? "at://\(plain.dropFirst(pages.count))" : plain
        guard uri.hasPrefix("at://") else { return nil }
        let parts = uri.dropFirst("at://".count).split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        guard parts.count == 3, ATIdentityWire.isDID(parts[0]), !parts.contains(where: \.isEmpty) else { return nil }
        return uri
    }
}

/// The server that signs an account in. Each PDS names its authorization server.
public struct AuthServer: Codable, Equatable, Sendable {
    public let issuer: String
    public let authorizationEndpoint: URL
    public let tokenEndpoint: URL
    public let pushedAuthorizationRequestEndpoint: URL

    enum CodingKeys: String, CodingKey {
        case issuer
        case authorizationEndpoint = "authorization_endpoint"
        case tokenEndpoint = "token_endpoint"
        case pushedAuthorizationRequestEndpoint = "pushed_authorization_request_endpoint"
    }

    public init(issuer: String, authorizationEndpoint: URL, tokenEndpoint: URL, pushedAuthorizationRequestEndpoint: URL) {
        self.issuer = issuer
        self.authorizationEndpoint = authorizationEndpoint
        self.tokenEndpoint = tokenEndpoint
        self.pushedAuthorizationRequestEndpoint = pushedAuthorizationRequestEndpoint
    }
}

public struct TokenReply: Decodable, Equatable, Sendable {
    public let accessToken: String
    public let refreshToken: String?
    /// The DID of the account.
    public let sub: String
    public let scope: String?
    public let expiresIn: Int?

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case sub, scope
        case expiresIn = "expires_in"
    }
}

public enum OAuthError: Error, Equatable, Sendable {
    case refused(String)
    case stateMismatch
    case noCode
    /// The reply came from a server that is not the server of the account.
    case wrongServer
    /// The server signed in an account that is not the account that the player named.
    case wrongAccount
    case noPermission
}

extension OAuthError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case let .refused(message): message
        case .stateMismatch, .noCode: "The sign-in did not finish. Try again."
        case .wrongServer: "The sign-in came from a server that is not the server of this account."
        case .wrongAccount: "The server signed in a different account."
        case .noPermission: "The server did not give the permission to write game records."
        }
    }
}

/// atproto OAuth: PKCE, pushed authorization requests (PAR), and DPoP.
/// These functions make the requests and read the replies. They send nothing.
public enum ATOAuth {
    struct Resource: Decodable {
        let authorizationServers: [String]
        enum CodingKeys: String, CodingKey { case authorizationServers = "authorization_servers" }
    }

    struct Pushed: Decodable {
        let requestURI: String
        enum CodingKeys: String, CodingKey { case requestURI = "request_uri" }
    }

    /// A PDS says here which server signs its accounts in.
    public static func resourceURL(pds: URL) -> URL {
        Wire.url(pds, path: "/.well-known/oauth-protected-resource")
    }

    public static func serverURL(issuer: String) -> URL? {
        URL(string: issuer).map { Wire.url($0, path: "/.well-known/oauth-authorization-server") }
    }

    /// The address of the authorization server, from the reply of the PDS.
    public static func issuer(fromResource data: Data) throws -> String {
        guard let issuer = (try? JSONDecoder().decode(Resource.self, from: data))?.authorizationServers.first else {
            throw ServerError.malformed("the data server names no authorization server")
        }
        return issuer
    }

    /// The server must be the server that the PDS named, and all its addresses must be HTTPS.
    public static func server(from data: Data, issuer: String) throws -> AuthServer {
        guard let server = try? JSONDecoder().decode(AuthServer.self, from: data) else {
            throw ServerError.malformed("the description of the authorization server")
        }
        let addresses = [server.authorizationEndpoint, server.tokenEndpoint, server.pushedAuthorizationRequestEndpoint]
        guard server.issuer == issuer, addresses.allSatisfy({ $0.scheme == "https" }) else { throw OAuthError.wrongServer }
        return server
    }

    /// The app sends the parameters of the sign-in directly to the server, before it opens the sign-in page.
    public static func pushRequest(
        server: AuthServer, client: ATClient, challenge: String, state: String, account: String
    ) -> URLRequest {
        Wire.form(server.pushedAuthorizationRequestEndpoint, [
            ("client_id", client.clientId),
            ("response_type", "code"),
            ("redirect_uri", client.redirectURI),
            ("scope", ATClient.scope),
            ("state", state),
            ("code_challenge", challenge),
            ("code_challenge_method", "S256"),
            ("login_hint", account),
        ])
    }

    public static func requestURI(from reply: (Data, HTTPURLResponse)) throws -> String {
        try Wire.decode(Pushed.self, reply, what: "the pushed request").requestURI
    }

    /// The sign-in page. It names only the client and the pushed request.
    public static func authorizeURL(server: AuthServer, client: ATClient, requestURI: String) -> URL {
        Wire.url(server.authorizationEndpoint, path: "", query: [("client_id", client.clientId), ("request_uri", requestURI)])
    }

    /// Reads the code from the redirect. The state and the server (`iss`) must be the ones of this sign-in.
    public static func code(from callback: URL, expectedState: String, issuer: String) throws -> String {
        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let value = { (name: String) in items.first { $0.name == name }?.value }
        if let error = value("error") { throw OAuthError.refused(value("error_description") ?? error) }
        guard value("state") == expectedState else { throw OAuthError.stateMismatch }
        guard value("iss") == issuer else { throw OAuthError.wrongServer }
        guard let code = value("code") else { throw OAuthError.noCode }
        return code
    }

    public static func tokenRequest(server: AuthServer, client: ATClient, code: String, verifier: String) -> URLRequest {
        Wire.form(server.tokenEndpoint, [
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", client.redirectURI),
            ("client_id", client.clientId),
            ("code_verifier", verifier),
        ])
    }

    public static func refreshRequest(tokenEndpoint: URL, client: ATClient, refreshToken: String) -> URLRequest {
        Wire.form(tokenEndpoint, [
            ("grant_type", "refresh_token"),
            ("refresh_token", refreshToken),
            ("client_id", client.clientId),
        ])
    }

    /// Reads the tokens. The account must be the account of this sign-in, and the server must give the atproto scope.
    public static func tokens(from reply: (Data, HTTPURLResponse), did: String) throws -> TokenReply {
        let tokens = try Wire.decode(TokenReply.self, reply, what: "the tokens")
        guard tokens.sub == did else { throw OAuthError.wrongAccount }
        guard (tokens.scope ?? "").split(separator: " ").contains("atproto") else { throw OAuthError.noPermission }
        return tokens
    }
}

/// RFC 7636 proof key.
public enum PKCE {
    public static func verifier(randomBytes: [UInt8]) -> String {
        Wire.base64URL(Data(randomBytes))
    }

    public static func challenge(for verifier: String) -> String {
        Wire.base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
    }

    public static func randomBytes(count: Int = 32) -> [UInt8] {
        var generator = SystemRandomNumberGenerator()
        return (0 ..< count).map { _ in UInt8.random(in: .min ... .max, using: &generator) }
    }
}
