import Foundation
import Testing
@testable import KennerspielKit

@Suite("MCP wire format")
struct WireTests {
    @Test func makesAToolCall() throws {
        let request = try MCPWire.request(
            endpoint: URL(string: "https://kennerspiel.com/api/mcp")!,
            token: "t0k",
            sessionId: "s1",
            id: 7,
            method: "tools/call",
            params: MCPWire.toolCallParams(name: "make_move", arguments: ["command": "USE LR2"])
        )
        #expect(request.httpMethod == "POST")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer t0k")
        #expect(request.value(forHTTPHeaderField: "Mcp-Session-Id") == "s1")
        #expect(request.value(forHTTPHeaderField: "Accept")?.contains("text/event-stream") == true)
        let body = try JSONDecoder().decode(JSONValue.self, from: request.httpBody!)
        #expect(body == [
            "jsonrpc": "2.0",
            "id": 7,
            "method": "tools/call",
            "params": ["name": "make_move", "arguments": ["command": "USE LR2"]],
        ])
    }

    @Test func leavesOutTheIdOfANotification() throws {
        let request = try MCPWire.request(
            endpoint: URL(string: "https://kennerspiel.com/api/mcp")!,
            token: "t", sessionId: nil, id: nil, method: "notifications/initialized", params: nil
        )
        let body = try JSONDecoder().decode(JSONValue.self, from: request.httpBody!)
        #expect(body == ["jsonrpc": "2.0", "method": "notifications/initialized"])
        #expect(request.value(forHTTPHeaderField: "Mcp-Session-Id") == nil)
    }

    @Test func readsAnEventStream() throws {
        let stream = "event: message\r\ndata: {\"jsonrpc\":\"2.0\",\"id\":1,\"result\":{\"content\":[{\"type\":\"text\",\"text\":\"{\\\"ok\\\":true}\"}]}}\r\n\r\n"
        let payload = MCPWire.payload(Data(stream.utf8), contentType: "text/event-stream")
        #expect(try MCPWire.toolText(payload) == #"{"ok":true}"#)
    }

    @Test func readsPlainJSON() throws {
        let json = #"{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"[]"}]}}"#
        #expect(try MCPWire.toolText(MCPWire.payload(Data(json.utf8), contentType: "application/json")) == "[]")
    }

    @Test func givesTheReasonForARefusedMove() {
        let json = #"{"jsonrpc":"2.0","id":1,"result":{"isError":true,"content":[{"type":"text","text":"Illegal move"}]}}"#
        #expect(throws: MCPError.tool("Illegal move")) { try MCPWire.toolText(Data(json.utf8)) }
    }

    @Test func givesARPCError() {
        let json = #"{"jsonrpc":"2.0","id":1,"error":{"code":-32601,"message":"Method not found"}}"#
        #expect(throws: MCPError.rpc(code: -32601, message: "Method not found")) { try MCPWire.toolText(Data(json.utf8)) }
    }
}

/// A transport that answers from a list, and keeps the requests.
final class ScriptedTransport: HTTPTransport, @unchecked Sendable {
    var replies: [(String, [String: String])]
    var sent: [URLRequest] = []
    let lock = NSLock()

    init(_ replies: [(String, [String: String])]) {
        self.replies = replies
    }

    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (body, headers) = lock.withLock {
            sent.append(request)
            return replies.removeFirst()
        }
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        return (Data(body.utf8), response)
    }
}

@Suite("MCP client")
struct ClientTests {
    @Test func initializesOnceThenCallsTools() async throws {
        let json = ["Content-Type": "application/json"]
        let transport = ScriptedTransport([
            (#"{"jsonrpc":"2.0","id":1,"result":{}}"#, json.merging(["Mcp-Session-Id": "abc"]) { $1 }),
            ("", [:]),
            (#"{"jsonrpc":"2.0","id":2,"result":{"content":[{"type":"text","text":"[]"}]}}"#, json),
            (#"{"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"{}"}]}}"#, json),
        ])
        let client = MCPClient(endpoint: URL(string: "https://kennerspiel.com/api/mcp")!, token: "t", transport: transport)
        let service = GameService(client: client)
        let games = try await service.listMyGames()
        try await service.makeMove("00000000-0000-4000-8000-000000000001", command: "COMMIT")
        #expect(games.isEmpty)
        #expect(transport.sent.count == 4)
        #expect(transport.sent.last?.value(forHTTPHeaderField: "Mcp-Session-Id") == "abc")
        let last = try JSONDecoder().decode(JSONValue.self, from: transport.sent[3].httpBody!)
        #expect(last == [
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": [
                "name": "make_move",
                "arguments": ["instance_id": "00000000-0000-4000-8000-000000000001", "command": "COMMIT"],
            ],
        ])
    }
}
