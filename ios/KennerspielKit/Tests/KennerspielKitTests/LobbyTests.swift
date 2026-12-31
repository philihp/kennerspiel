import Foundation
import Testing
@testable import KennerspielKit

@Suite("Lobby: the mode of a game")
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
}
