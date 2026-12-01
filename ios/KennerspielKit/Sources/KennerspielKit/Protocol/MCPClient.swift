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
        guard let http = response as? HTTPURLResponse else { throw MCPError.malformed("no HTTP response") }
        return (data, http)
    }
}

/// Sends MCP tool calls to the Kennerspiel server.
/// The server holds the game engine. This client only sends text and reads JSON.
public actor MCPClient {
    public let endpoint: URL
    let token: String
    let transport: HTTPTransport
    var sessionId: String?
    var initialized = false
    var nextId = 1

    public init(endpoint: URL, token: String, transport: HTTPTransport = URLSessionTransport()) {
        self.endpoint = endpoint
        self.token = token
        self.transport = transport
    }

    /// Calls one tool and decodes the JSON document in its reply.
    public func call<T: Decodable>(_ name: String, _ arguments: [String: JSONValue] = [:], as type: T.Type) async throws -> T {
        let text = try await callText(name, arguments)
        do {
            return try JSONDecoder().decode(type, from: Data(text.utf8))
        } catch {
            throw MCPError.malformed("\(name): \(error)")
        }
    }

    public func callText(_ name: String, _ arguments: [String: JSONValue] = [:]) async throws -> String {
        try await handshake()
        let data = try await post(method: "tools/call", params: MCPWire.toolCallParams(name: name, arguments: arguments), expectsReply: true)
        return try MCPWire.toolText(data)
    }

    func handshake() async throws {
        guard !initialized else { return }
        _ = try await post(method: "initialize", params: MCPWire.initializeParams, expectsReply: true)
        _ = try await post(method: "notifications/initialized", params: nil, expectsReply: false)
        initialized = true
    }

    func post(method: String, params: JSONValue?, expectsReply: Bool) async throws -> Data {
        let id: Int? = expectsReply ? nextId : nil
        if expectsReply { nextId += 1 }
        let request = try MCPWire.request(
            endpoint: endpoint, token: token, sessionId: sessionId, id: id, method: method, params: params
        )
        let (data, response) = try await transport.send(request)
        try MCPWire.checkStatus(response)
        if let session = response.value(forHTTPHeaderField: MCPWire.sessionHeader) { sessionId = session }
        return MCPWire.payload(data, contentType: response.value(forHTTPHeaderField: "Content-Type"))
    }
}
