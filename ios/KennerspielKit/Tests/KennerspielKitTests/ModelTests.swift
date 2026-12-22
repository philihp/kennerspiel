import Foundation
import Testing
@testable import KennerspielKit

@Suite("Game state from the server")
struct ModelTests {
    let snapshot = try! JSONDecoder().decode(GameSnapshot.self, from: Data(getGameFullFixture.utf8))

    @Test func decodesTheSnapshot() {
        #expect(snapshot.instanceId == "00000000-0000-4000-8000-000000000001")
        #expect(snapshot.myColors == [.red])
        #expect(snapshot.status == "PLAYING")
        #expect(snapshot.state?.config?.country == "france")
        #expect(snapshot.state?.players?.map(\.seat) == [.red, .blue])
    }

    @Test func decodesLandCells() throws {
        let red = try #require(snapshot.state?.players?.first)
        #expect(red.landscape.count == 2)
        #expect(red.landscape[0][0] == LandCell(land: nil))
        #expect(red.landscape[0][4] == LandCell(land: "P", erection: "LFO"))
        #expect(red.landscape[1][6].structure == "LR3")
        #expect(red.landscape[1][2].isMoor)
    }

    @Test func decodesResourcesAndRondel() throws {
        let red = try #require(snapshot.state?.players?.first)
        #expect(red.resources["wood"] == 3)
        #expect(red.resources["peat"] == 3)
        #expect(red.resources["reliquary"] == 0)
        #expect(snapshot.state?.rondel?.pointingBefore == 2)
        #expect(snapshot.state?.rondel?.tokens["joker"] == 0)
    }

    @Test func knowsWhoIsActive() {
        #expect(snapshot.state?.frame?.round == 2)
        #expect(snapshot.myTableau?.seat == .red)
    }

    @Test func decodesASetupGameWithoutState() throws {
        let json = #"{"instance_id":"x","status":"SETUP","note":"n","commands":["CONFIG 1 france long"],"seats":[]}"#
        let setup = try JSONDecoder().decode(GameSnapshot.self, from: Data(json.utf8))
        #expect(setup.state == nil)
        #expect(setup.status == "SETUP")
        #expect(setup.myTurn == false)
        #expect(setup.hasStarted == false)
        #expect(setup.lobby?.freeColors == Seat.allCases)
    }

    @Test func decodesTheLobbyOfAGameThatDidNotStart() throws {
        let setup = try JSONDecoder().decode(GameSnapshot.self, from: Data(lobbyFixture.utf8))
        let lobby = try #require(setup.lobby)
        #expect(setup.state == nil)
        #expect(lobby.instanceId == "i1")
        #expect(lobby.isOwner)
        #expect(lobby.config == GameConfig(players: 2, length: "long", country: "france"))
        #expect(lobby.setup == LobbySetup())
        #expect(lobby.seats == [LobbySeat(color: .red, isMe: true), LobbySeat(color: .green, isMe: false)])
        #expect(lobby.myColors == [.red])
        #expect(lobby.freeColors == [.blue, .white])
        #expect(lobby.canStart)
        #expect(lobby.seat(.green)?.isMe == false)
        #expect(lobby.seat(.blue) == nil)
    }

    @Test func aStartedGameHasNoLobby() {
        #expect(snapshot.hasStarted)
        #expect(snapshot.lobby == nil)
        #expect(snapshot.tableau(of: .blue)?.color == "B")
    }

    @Test func listsTheGoodsOfAPlayer() throws {
        let red = try #require(snapshot.state?.players?.first)
        #expect(red.stock == [
            Good(name: "peat", count: 3), Good(name: "penny", count: 1), Good(name: "clay", count: 1),
            Good(name: "wood", count: 3), Good(name: "grain", count: 1), Good(name: "sheep", count: 1),
        ])
    }

    @Test func decodesTheGameList() throws {
        let json = #"[{"instance_id":"a","my_colors":["red"],"status":"PLAYING","active_color":"blue","my_turn":false,"move_count":9,"updated_at":"2026-12-01T05:00:00Z"}]"#
        let games = try JSONDecoder().decode([GameListing].self, from: Data(json.utf8))
        #expect(games.first?.activeColor == .blue)
        #expect(games.first?.moveCount == 9)
        #expect(games.first?.isLobby == false)
        #expect(GameListing(instanceId: "b", myColors: [.red], status: "SETUP").isLobby)
    }
}
