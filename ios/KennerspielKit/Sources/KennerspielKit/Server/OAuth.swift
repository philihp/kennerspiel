import CryptoKit
import Foundation

/// OAuth 2.1 with PKCE against the Kennerspiel server (the same flow that Claude and ChatGPT use).
/// These functions make the requests and read the replies. The app opens the sign-in page.
public struct OAuthFlow: Sendable {
    public let issuer: URL
    public let redirectURI: String
    public let clientName: String
    public let scope: String

    public init(
        issuer: URL,
        redirectURI: String = "com.kennerspiel.app:/oauth",
        clientName: String = "Kennerspiel for iOS",
        scope: String = "play"
    ) {
        self.issuer = issuer
        self.redirectURI = redirectURI
        self.clientName = clientName
        self.scope = scope
    }

    /// The scheme that the sign-in sheet waits for.
    public var callbackScheme: String { String(redirectURI.prefix { $0 != ":" }) }

    public var mcpEndpoint: URL { issuer.appendingPathComponent("api/mcp") }

    public struct Registration: Decodable, Equatable, Sendable {
        public let clientId: String
        enum CodingKeys: String, CodingKey { case clientId = "client_id" }
    }

    public struct Token: Codable, Equatable, Sendable {
        public let accessToken: String
        public let expiresIn: Int?
        enum CodingKeys: String, CodingKey {
            case accessToken = "access_token"
            case expiresIn = "expires_in"
        }
    }

    /// RFC 7591 dynamic client registration. A public client: no secret.
    public func registrationRequest() throws -> URLRequest {
        var request = URLRequest(url: issuer.appendingPathComponent("register"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let body: JSONValue = [
            "client_name": .string(clientName),
            "redirect_uris": .strings([redirectURI]),
            "token_endpoint_auth_method": "none",
            "grant_types": ["authorization_code"],
            "response_types": ["code"],
            "scope": .string(scope),
        ]
        request.httpBody = try JSONEncoder().encode(body)
        return request
    }

    public func authorizeURL(clientId: String, challenge: String, state: String) -> URL {
        var components = URLComponents(url: issuer.appendingPathComponent("authorize"), resolvingAgainstBaseURL: false)!
        components.queryItems = [
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "scope", value: scope),
            URLQueryItem(name: "resource", value: issuer.absoluteString),
        ]
        return components.url!
    }

    public func tokenRequest(clientId: String, code: String, verifier: String) -> URLRequest {
        var request = URLRequest(url: issuer.appendingPathComponent("token"))
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(Self.formEncode([
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", redirectURI),
            ("client_id", clientId),
            ("code_verifier", verifier),
        ]).utf8)
        return request
    }

    /// Reads the code from the redirect, and checks the state.
    public static func code(from callback: URL, expectedState: String) throws -> String {
        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let value = { (name: String) in items.first { $0.name == name }?.value }
        if let error = value("error") { throw OAuthError.refused(value("error_description") ?? error) }
        guard value("state") == expectedState else { throw OAuthError.stateMismatch }
        guard let code = value("code") else { throw OAuthError.noCode }
        return code
    }

    static let formAllowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))

    static func formEncode(_ pairs: [(String, String)]) -> String {
        pairs
            .map { key, value in
                [key, value].map { $0.addingPercentEncoding(withAllowedCharacters: formAllowed) ?? $0 }.joined(separator: "=")
            }
            .joined(separator: "&")
    }
}

public enum OAuthError: Error, Equatable, Sendable {
    case refused(String)
    case stateMismatch
    case noCode
}

/// RFC 7636 proof key.
public enum PKCE {
    public static func verifier(randomBytes: [UInt8]) -> String {
        base64URL(Data(randomBytes))
    }

    public static func challenge(for verifier: String) -> String {
        base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
    }

    public static func randomBytes(count: Int = 32) -> [UInt8] {
        var generator = SystemRandomNumberGenerator()
        return (0 ..< count).map { _ in UInt8.random(in: .min ... .max, using: &generator) }
    }

    static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
