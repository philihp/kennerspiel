import Foundation

public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

public struct URLSessionTransport: HTTPTransport {
    let session: URLSession

    public init(session: URLSession = .shared) {
        self.session = session
    }

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw ServerError.malformed("no HTTP response") }
        return (data, http)
    }
}

public enum ServerError: Error, Equatable, Sendable {
    /// The session of the account ended. The player must sign in again.
    case unauthorized
    case http(Int)
    /// A server refused. The text tells why, for example an illegal move.
    case refused(String)
    case malformed(String)
}

extension ServerError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .unauthorized: "Sign in again."
        case let .http(code): "The server sent HTTP \(code)."
        case let .refused(message): message
        case let .malformed(message): "The reply was not correct: \(message)"
        }
    }
}

/// Small functions that make requests and read replies. They send nothing.
enum Wire {
    static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    static let formAllowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))

    static func formEncode(_ pairs: [(String, String)]) -> String {
        pairs
            .map { key, value in
                [key, value].map { $0.addingPercentEncoding(withAllowedCharacters: formAllowed) ?? $0 }.joined(separator: "=")
            }
            .joined(separator: "&")
    }

    static func get(_ url: URL) -> URLRequest {
        var request = URLRequest(url: url)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }

    static func form(_ url: URL, _ pairs: [(String, String)]) -> URLRequest {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = Data(formEncode(pairs).utf8)
        return request
    }

    static func json(_ url: URL, _ body: JSONValue) throws -> URLRequest {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = try JSONEncoder().encode(body)
        return request
    }

    /// A URL with a query. The values are percent-encoded, also the characters `:` and `/` of an AT-URI.
    static func url(_ base: URL, path: String, query: [(String, String)] = []) -> URL {
        let text = base.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + path
        return URL(string: query.isEmpty ? text : "\(text)?\(formEncode(query))") ?? base
    }

    /// The text that a server gives as the reason of an error: `error_description`, `message` or `error`.
    static func reason(_ data: Data) -> String? {
        guard case let .object(fields)? = try? JSONDecoder().decode(JSONValue.self, from: data) else { return nil }
        return ["error_description", "message", "error"].lazy.compactMap { key -> String? in
            if case let .string(text)? = fields[key] { return text }
            return nil
        }.first
    }

    static func errorCode(_ data: Data) -> String? {
        guard case let .object(fields)? = try? JSONDecoder().decode(JSONValue.self, from: data),
              case let .string(code)? = fields["error"] else { return nil }
        return code
    }

    /// Reads a JSON reply. A reply that is not 2xx gives the reason of the server.
    static func decode<T: Decodable>(_ type: T.Type, _ reply: (Data, HTTPURLResponse), what: String) throws -> T {
        let (data, response) = reply
        guard (200 ..< 300).contains(response.statusCode) else {
            throw reason(data).map(ServerError.refused) ?? ServerError.http(response.statusCode)
        }
        do {
            return try JSONDecoder().decode(type, from: data)
        } catch {
            throw ServerError.malformed("\(what): \(error)")
        }
    }
}
