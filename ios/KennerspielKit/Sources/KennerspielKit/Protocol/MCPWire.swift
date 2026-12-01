import Foundation

/// The JSON-RPC envelope of the MCP Streamable HTTP transport.
/// Pure functions only: they make requests and read replies. `MCPClient` sends them.
public enum MCPWire {
    public static let protocolVersion = "2025-06-18"
    public static let sessionHeader = "Mcp-Session-Id"

    struct Request: Encodable {
        let jsonrpc = "2.0"
        let id: Int?
        let method: String
        let params: JSONValue?
    }

    struct RPCError: Decodable, Equatable {
        let code: Int
        let message: String
    }

    struct Content: Decodable, Equatable {
        let type: String
        let text: String?
    }

    struct ToolResult: Decodable, Equatable {
        let content: [Content]
        let isError: Bool?
    }

    struct Response<Result: Decodable>: Decodable {
        let id: Int?
        let result: Result?
        let error: RPCError?
    }

    public static func request(
        endpoint: URL,
        token: String,
        sessionId: String?,
        id: Int?,
        method: String,
        params: JSONValue?
    ) throws -> URLRequest {
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json, text/event-stream", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(protocolVersion, forHTTPHeaderField: "MCP-Protocol-Version")
        if let sessionId { request.setValue(sessionId, forHTTPHeaderField: sessionHeader) }
        request.httpBody = try JSONEncoder().encode(Request(id: id, method: method, params: params))
        return request
    }

    public static func toolCallParams(name: String, arguments: [String: JSONValue]) -> JSONValue {
        .object(["name": .string(name), "arguments": .object(arguments)])
    }

    public static let initializeParams: JSONValue = [
        "protocolVersion": .string(protocolVersion),
        "capabilities": [:],
        "clientInfo": ["name": "kennerspiel-ios", "version": "0.1.0"],
    ]

    /// The server can reply with plain JSON or with a Server-Sent Events stream.
    /// For an event stream, the JSON-RPC reply is the last `data:` line.
    public static func payload(_ data: Data, contentType: String?) -> Data {
        guard contentType?.lowercased().contains("text/event-stream") == true,
              let text = String(data: data, encoding: .utf8)
        else { return data }
        let dataLines = text
            .components(separatedBy: "\n")
            .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: "\r")) }
            .filter { $0.hasPrefix("data:") }
            .map { String($0.dropFirst("data:".count)).trimmingCharacters(in: .whitespaces) }
        return Data((dataLines.last ?? "").utf8)
    }

    /// Reads the text of a `tools/call` reply. The Kennerspiel tools put one JSON document in it.
    public static func toolText(_ data: Data) throws -> String {
        let response = try JSONDecoder().decode(Response<ToolResult>.self, from: data)
        if let error = response.error { throw MCPError.rpc(code: error.code, message: error.message) }
        guard let result = response.result else { throw MCPError.malformed("reply has no result") }
        let text = result.content.compactMap(\.text).joined()
        if result.isError == true { throw MCPError.tool(text) }
        return text
    }

    public static func checkStatus(_ response: HTTPURLResponse) throws {
        switch response.statusCode {
        case 200 ..< 300: return
        case 401, 403: throw MCPError.unauthorized
        default: throw MCPError.http(response.statusCode)
        }
    }
}

public enum MCPError: Error, Equatable, Sendable {
    case unauthorized
    case http(Int)
    case rpc(code: Int, message: String)
    /// The tool refused. The text tells why, for example an illegal move.
    case tool(String)
    case malformed(String)
}

extension MCPError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .unauthorized: "Sign in again."
        case let .http(code): "The server sent HTTP \(code)."
        case let .rpc(_, message): message
        case let .tool(message): message
        case let .malformed(message): "The reply was not correct: \(message)"
        }
    }
}
