import CryptoKit
import Foundation

/// The key of one sign-in. atproto binds each token to a key (DPoP, RFC 9449): each request has a proof,
/// a small signed text that only the holder of the key can make. A token that leaks is of no use without the key.
public struct DPoPKey: Codable, Equatable, Sendable {
    /// The private key (P-256), as CryptoKit writes it.
    public let raw: Data

    public init() {
        raw = P256.Signing.PrivateKey().rawRepresentation
    }

    public init(raw: Data) {
        self.raw = raw
    }

    struct Header: Encodable {
        let typ = "dpop+jwt"
        let alg = "ES256"
        let jwk: [String: String]
    }

    struct Claims: Encodable {
        let jti: String
        let htm: String
        let htu: String
        let iat: Int
        let nonce: String?
        let ath: String?
    }

    /// The public key, as a JSON Web Key.
    public func jwk() throws -> [String: String] {
        // the raw form of a P-256 public key is X then Y, 32 bytes each
        let point = try P256.Signing.PrivateKey(rawRepresentation: raw).publicKey.rawRepresentation
        return [
            "kty": "EC",
            "crv": "P-256",
            "x": Wire.base64URL(Data(point.prefix(32))),
            "y": Wire.base64URL(Data(point.suffix(32))),
        ]
    }

    /// The address that a proof is for: the URL with no query and no fragment.
    static func target(_ url: URL) -> String {
        var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        components?.query = nil
        components?.fragment = nil
        return components?.string ?? url.absoluteString
    }

    /// The hash of an access token, as a proof names it.
    static func hash(ofToken token: String) -> String {
        Wire.base64URL(Data(SHA256.hash(data: Data(token.utf8))))
    }

    /// A proof for one request. `nonce` is the last nonce of that server. `accessToken` is the token of the request.
    public func proof(
        method: String, url: URL, nonce: String?, accessToken: String?, id: String, issuedAt: Int
    ) throws -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        let claims = Claims(
            jti: id, htm: method.uppercased(), htu: Self.target(url), iat: issuedAt, nonce: nonce,
            ath: accessToken.map(Self.hash(ofToken:))
        )
        let head = Wire.base64URL(try encoder.encode(Header(jwk: try jwk())))
        let body = Wire.base64URL(try encoder.encode(claims))
        let signature = try P256.Signing.PrivateKey(rawRepresentation: raw).signature(for: Data("\(head).\(body)".utf8))
        return "\(head).\(body).\(Wire.base64URL(signature.rawRepresentation))"
    }
}

/// Sends requests with a proof. Each server gives a nonce that the next proof for that server must have.
/// When a server refuses a proof because its nonce is old, the sender tries one more time with the new nonce.
public actor ProofSender {
    public nonisolated let key: DPoPKey
    let transport: HTTPTransport
    let now: @Sendable () -> Date
    var nonces: [String: String] = [:]

    public init(key: DPoPKey, transport: HTTPTransport, now: @escaping @Sendable () -> Date = { Date() }) {
        self.key = key
        self.transport = transport
        self.now = now
    }

    public func send(_ request: URLRequest, accessToken: String? = nil) async throws -> (Data, HTTPURLResponse) {
        let first = try await attempt(request, accessToken: accessToken)
        guard Self.asksForNonce(first) else { return first }
        return try await attempt(request, accessToken: accessToken)
    }

    func attempt(_ request: URLRequest, accessToken: String?) async throws -> (Data, HTTPURLResponse) {
        guard let url = request.url else { throw ServerError.malformed("a request with no URL") }
        let server = url.host ?? ""
        var signed = request
        let proof = try key.proof(
            method: request.httpMethod ?? "GET", url: url, nonce: nonces[server], accessToken: accessToken,
            id: UUID().uuidString, issuedAt: Int(now().timeIntervalSince1970)
        )
        signed.setValue(proof, forHTTPHeaderField: "DPoP")
        if let accessToken { signed.setValue("DPoP \(accessToken)", forHTTPHeaderField: "Authorization") }
        let reply = try await transport.send(signed)
        if let nonce = reply.1.value(forHTTPHeaderField: "DPoP-Nonce") { nonces[server] = nonce }
        return reply
    }

    /// An authorization server says `use_dpop_nonce` in its JSON reply (400). A PDS says it in WWW-Authenticate (401).
    static func asksForNonce(_ reply: (Data, HTTPURLResponse)) -> Bool {
        let (data, response) = reply
        guard response.statusCode == 400 || response.statusCode == 401 else { return false }
        let challenge = response.value(forHTTPHeaderField: "WWW-Authenticate") ?? ""
        return challenge.contains("use_dpop_nonce") || Wire.errorCode(data) == "use_dpop_nonce"
    }
}
