import Foundation
import Testing
@testable import KennerspielKit

/// The reply of a tool call with a text content.
func toolReply(id: Int, text: String) -> String {
    let escaped = String(data: try! JSONEncoder().encode(text), encoding: .utf8)!
    return #"{"jsonrpc":"2.0","id":\#(id),"result":{"content":[{"type":"text","text":\#(escaped)}]}}"#
}

@Suite("Lobby: the mode of a game and the lobby tools")
struct LobbyTests {
    @Test func offersTheModesOfTheWebsiteLobby() {
        #expect(LobbySetup.choices(players: 1) == [LobbySetup(), LobbySetup(variant: "robbins"), LobbySetup(variant: "robbins!")])
        #expect(LobbySetup.choices(players: 3) == [LobbySetup(), LobbySetup(length: "short")])
    }

    @Test func namesAMode() {
        #expect(LobbySetup().title(players: 1) == "France")
        #expect(LobbySetup().title(players: 2) == "France (long)")
        #expect(LobbySetup(length: "short").title(players: 3) == "France (short)")
        #expect(LobbySetup(variant: "robbins").title(players: 1) == "France (Robbins)")
        #expect(LobbySetup(country: "ireland", variant: "robbins!").title(players: 1) == "Ireland (Robbins, aggressive)")
    }

    @Test func makesTheArgumentsOfAMode() {
        #expect(GameService.arguments(of: LobbySetup()) == ["country": "france", "length": "long"])
        #expect(GameService.arguments(of: LobbySetup(variant: "robbins")) == ["country": "france", "length": "long", "variant": "robbins"])
        // `configure_game` removes the variant with null.
        #expect(GameService.arguments(of: LobbySetup(length: "short"), clearsVariant: true)
            == ["country": "france", "length": "short", "variant": .null])
    }

    @Test func callsTheLobbyToolsOfTheServer() async throws {
        let json = ["Content-Type": "application/json"]
        let transport = ScriptedTransport([
            (#"{"jsonrpc":"2.0","id":1,"result":{}}"#, json),
            ("", [:]),
            (toolReply(id: 2, text: lobbyFixture), json),
            (toolReply(id: 3, text: lobbyFixture), json),
            (toolReply(id: 4, text: lobbyFixture), json),
            (toolReply(id: 5, text: "joined"), json),
            (toolReply(id: 6, text: "started"), json),
        ])
        let client = MCPClient(endpoint: URL(string: "https://kennerspiel.com/api/mcp")!, token: "t", transport: transport)
        let service = GameService(client: client)
        let lobby = try await service.createGame(color: .green, setup: LobbySetup(variant: "robbins"))
        _ = try await service.leave("i1", color: nil)
        _ = try await service.configure("i1", setup: LobbySetup())
        try await service.join("i1", color: .blue)
        try await service.start("i1")
        let calls = try transport.sent.dropFirst(2).map { request in
            try JSONDecoder().decode(JSONValue.self, from: request.httpBody ?? Data())
        }
        let call = { (id: Int, name: String, arguments: JSONValue) -> JSONValue in
            ["jsonrpc": "2.0", "id": .number(Double(id)), "method": "tools/call", "params": ["name": .string(name), "arguments": arguments]]
        }
        #expect(lobby.seats.map(\.color) == [.red, .green])
        #expect(calls == [
            call(2, "create_game", ["color": "green", "country": "france", "length": "long", "variant": "robbins"]),
            call(3, "leave_game", ["instance_id": "i1"]),
            call(4, "configure_game", ["instance_id": "i1", "country": "france", "length": "long", "variant": .null]),
            call(5, "join_game", ["instance": "i1", "color": "blue"]),
            call(6, "start_game", ["instance_id": "i1"]),
        ])
    }
}
