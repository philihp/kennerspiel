import Foundation
import Testing
@testable import KennerspielKit

@MainActor
@Suite("Play: the game on the screen")
struct GameStoreTests {
    let mine = decodeSnapshot(myTurnFixture)
    let forest = LandPoint(col: 2, row: 0)
    let farmyard = LandPoint(col: 2, row: 1)

    /// The game after red felled the trees of the forest at column 2, row 0.
    var felled: GameSnapshot {
        decodeSnapshot(myTurnFixture.replacingOccurrences(
            of: #"["P"],["P"],["P","LFO"],["P"],["H","LR1"]"#, with: #"["P"],["P"],["P"],["P"],["H","LR1"]"#
        ))
    }

    func store(_ service: FakeService) -> GameStore {
        GameStore(instanceId: "g1", service: service, tileset: AppFiles.tileset, clock: { 100 })
    }

    @Test func loadsTheEstateAndTheLegalMoves() async {
        let game = store(FakeService(snapshots: [mine], legal: [[]: ["FELL_TREES", "USE"]]))
        await game.load()
        #expect(game.snapshot == mine)
        #expect(game.message == nil)
        #expect(game.isHome)
        #expect(game.seats == [.red, .blue])
        #expect(game.cells.count == 36)
        #expect(game.plan.grounds.count == 36)
        #expect(game.legal.completions == ["FELL_TREES", "USE"])
        #expect(!game.canSend)
    }

    @Test func asksForNoMovesWhenItIsNotTheTurnOfThisPlayer() async {
        let game = store(FakeService(snapshots: [decodeSnapshot(getGameFullFixture)], legal: [[]: ["USE"]]))
        await game.load()
        #expect(game.legal.completions == [])
    }

    @Test func composesAMoveFromATapAndSendsItAsText() async {
        let service = FakeService(snapshots: [mine, felled], legal: [
            []: ["FELL_TREES", "CUT_PEAT"],
            ["FELL_TREES"]: ["2 0", "1 1"],
            ["FELL_TREES", "2", "0"]: [""],
        ])
        let game = store(service)
        await game.load()
        await game.choose("FELL_TREES")
        #expect(game.places == [forest: "2 0", LandPoint(col: 1, row: 1): "1 1"])
        await game.tapped(forest)
        #expect(game.draft.command == "FELL_TREES 2 0")
        #expect(game.canSend)
        await game.choose("")
        #expect(service.sent == ["FELL_TREES 2 0"])
        #expect(game.draft.isEmpty)
        #expect(game.snapshot == felled)
        #expect(game.effects.map(\.kind) == [.treeFalls])
        #expect(game.effects.first?.point == forest)
        #expect(game.effects.first?.start == 100)
        #expect(game.walk.destination == Route.stand(at: forest))
        #expect(game.isBusy(at: 100.5) && !game.isBusy(at: 200))
    }

    @Test func keepsTheDraftWhenTheServerRefusesTheMove() async {
        let service = FakeService(snapshots: [mine], legal: [[]: ["COMMIT"], ["COMMIT"]: [""]])
        let game = store(service)
        await game.load()
        await game.choose("COMMIT")
        service.refuse = .tool("That move is not legal.")
        await game.send()
        #expect(game.message == "That move is not legal.")
        #expect(game.draft.command == "COMMIT")
        #expect(!game.sending)
    }

    @Test func aTapOnABuildingStartsUse() async {
        let game = store(FakeService(snapshots: [mine], legal: [
            []: ["USE", "BUILD"], ["USE"]: ["LR1", "LR2", "LR3"], ["USE", "LR2"]: ["", "Jo"],
        ]))
        await game.load()
        await game.tapped(farmyard)
        #expect(game.draft.command == "USE LR2")
        #expect(game.canSend)
        // The monk goes to the door of the Farmyard.
        #expect(game.walk.destination == Route.stand(at: farmyard, doorU: 0.4))
        #expect(game.stand(at: farmyard) == Route.stand(at: farmyard, doorU: 0.4))
    }

    @Test func aTapOnABuildingThatTheServerDoesNotListStartsNothing() async {
        let game = store(FakeService(snapshots: [mine], legal: [[]: ["USE"], ["USE"]: ["LR1"]]))
        await game.load()
        await game.tapped(farmyard)
        #expect(game.draft.isEmpty)
    }

    @Test func aTapOnLockedLandAsksForAPermit() async {
        let legal: [[String]: [String]] = [
            []: ["BUY_DISTRICT", "BUY_PLOT", "USE"],
            ["BUY_DISTRICT"]: ["-1", "2"],
            ["BUY_DISTRICT", "-1"]: ["PLAINS", "HILLS"],
            ["BUY_PLOT"]: ["0", "1"],
            ["BUY_PLOT", "0"]: ["COAST", "MOUNTAIN"],
        ]
        let district = store(FakeService(snapshots: [mine], legal: legal))
        await district.load()
        await district.tapped(LandPoint(col: 2, row: -1))
        #expect(district.draft.command == "BUY_DISTRICT -1")
        #expect(district.legal.completions == ["PLAINS", "HILLS"])
        let plot = store(FakeService(snapshots: [mine], legal: legal))
        await plot.load()
        await plot.tapped(LandPoint(col: -1, row: 0))
        #expect(plot.draft.command == "BUY_PLOT 0 COAST")
    }

    @Test func showsTheEstateOfADifferentSeatWithoutMoves() async {
        let game = store(FakeService(snapshots: [mine], legal: [[]: ["USE"], ["USE"]: ["LR2"]]))
        await game.load()
        game.view(.blue)
        #expect(game.viewedSeat == .blue)
        #expect(game.tableau?.color == "B")
        #expect(!game.isHome)
        await game.tapped(farmyard)
        #expect(game.draft.isEmpty)
        #expect(game.walk.destination == Route.stand(at: GameStore.home))
        game.view(.red)
        #expect(game.viewedSeat == nil)
        #expect(game.isHome)
    }

    @Test func theWispGoesToTheCloisterOfficeForALetter() async {
        let game = store(FakeService(snapshots: [mine]))
        let office = LandPoint(col: 4, row: 1)
        await game.load()
        game.play("WORK_CONTRACT G12 Pn")
        #expect(game.wispErrand?.point == office.grid)
        #expect(game.wispErrand?.until == 100 + 3.2)
        #expect(game.effects.map(\.kind) == [.letter])
        #expect(game.wispCentre(at: 101) == office.grid)
        #expect(game.wispCentre(at: 200) == game.walk.position(at: 200))
    }

    @Test func aUseSendsTheMonkAndTheWispToTheBuilding() async {
        let game = store(FakeService(snapshots: [mine]))
        await game.load()
        game.play("USE LR2 #2026-11-11T10:00:00Z")
        #expect(game.walk.destination == Route.stand(at: farmyard, doorU: 0.4))
        #expect(game.wispErrand?.point == farmyard.grid)
    }

    @Test func undoGoesToTheServer() async {
        let service = FakeService(snapshots: [mine])
        let game = store(service)
        await game.load()
        await game.undo()
        #expect(service.sent == ["undo"])
    }
}

@MainActor
@Suite("Play: the lobby and the hall")
struct LobbyStoreTests {
    func lobby(_ service: FakeService) async -> LobbyStore {
        let store = LobbyStore(instanceId: "i1", service: service)
        await store.load()
        return store
    }

    @Test func loadsTheSeatsAndTheModes() async {
        let store = await lobby(FakeService(lobby: FakeService.lobby(mine: [.red], others: [.green])))
        #expect(store.lobby?.seats.map(\.color) == [.red, .green])
        #expect(store.mySeat == .red)
        #expect(!store.started)
        #expect(store.choices == LobbySetup.choices(players: 2))
    }

    @Test func aTapOnAFreeSeatMovesThisPlayerThere() async {
        let service = FakeService(lobby: FakeService.lobby(mine: [.red], others: [.green]))
        let store = await lobby(service)
        await store.tapped(.blue)
        #expect(service.sent == ["join blue", "leave red"])
        #expect(store.lobby?.myColors == [.blue])
        #expect(!store.busy)
    }

    @Test func aTapOnTheSeatOfADifferentPlayerDoesNothing() async {
        let service = FakeService(lobby: FakeService.lobby(mine: [.red], others: [.green]))
        let store = await lobby(service)
        await store.tapped(.green)
        #expect(service.sent == [])
    }

    @Test func aTapOnTheSeatOfThisPlayerGivesItUp() async {
        let service = FakeService(lobby: FakeService.lobby(mine: [.red], others: [.green]))
        let store = await lobby(service)
        await store.tapped(.red)
        #expect(service.sent == ["leave red"])
        #expect(store.lobby?.myColors == [])
        #expect(store.mySeat == nil)
    }

    @Test func sendsANewModeToTheServer() async {
        let service = FakeService(lobby: FakeService.lobby(mine: [.red], others: [.green]))
        let store = await lobby(service)
        await store.choose(LobbySetup(length: "short"))
        #expect(service.sent == ["configure short -"])
        #expect(store.lobby?.setup == LobbySetup(length: "short"))
    }

    @Test func theStartOpensTheGame() async {
        let service = FakeService(snapshots: [decodeSnapshot(myTurnFixture)], lobby: FakeService.lobby(mine: [.red], others: [.green]))
        let store = await lobby(service)
        await store.start()
        #expect(service.sent == ["start"])
        #expect(store.started)
        #expect(store.message == nil)
    }

    @Test func showsTheReasonWhenTheServerRefuses() async {
        let service = FakeService(lobby: FakeService.lobby(mine: [.red], others: []))
        let store = await lobby(service)
        service.refuse = .tool("Ireland is not available.")
        await store.choose(LobbySetup(country: "ireland"))
        #expect(store.message == "Ireland is not available.")
        #expect(store.lobby?.setup == LobbySetup())
        #expect(!store.started)
    }

    @Test func theHallListsTheGamesAndMakesANewGame() async {
        let service = FakeService()
        let hall = HallStore(service: service)
        await hall.load()
        #expect(hall.loaded)
        #expect(hall.games.map(\.instanceId) == ["g1"])
        let made = await hall.create(color: .green, setup: LobbySetup(variant: "robbins"))
        #expect(made?.myColors == [.green])
        #expect(service.sent == ["list", "create green france long robbins"])
        #expect(!hall.busy)
    }

    @Test func theHallAsksForANewSignInWhenTheTokenIsOld() async {
        let service = FakeService()
        service.refuse = .unauthorized
        let hall = HallStore(service: service)
        await hall.load()
        #expect(hall.unauthorized)
        #expect(!hall.loaded)
        #expect(hall.message == nil)
    }
}

@Suite("Play: the demo town")
struct DemoServiceTests {
    func demo() throws -> DemoService {
        try DemoService(json: Data(contentsOf: AppFiles.showcase))
    }

    @Test func hasOneTownAndOneLobby() async throws {
        let games = try await demo().listMyGames(onlyMyTurn: false)
        #expect(games.map(\.instanceId) == [DemoService.townId, DemoService.firstLobbyId])
        #expect(games.map(\.isLobby) == [false, true])
    }

    @Test func givesTheTownAsAGameThatStarted() async throws {
        let town = try await demo().game(DemoService.townId)
        #expect(town.hasStarted)
        #expect(town.instanceId == DemoService.townId)
        #expect(town.myTableau?.seat == .red)
        #expect(town.myTableau.map { Estate.cells($0, margin: 0).count } == 36)
    }

    @Test func doesNotTakeMoves() async throws {
        let service = try demo()
        await #expect(throws: MCPError.self) { try await service.makeMove(DemoService.townId, command: "COMMIT") }
        #expect(try await service.legalMoves(DemoService.townId, partial: []).completions == [])
    }

    @Test func keepsLobbiesInMemory() async throws {
        let service = try demo()
        let made = try await service.createGame(color: .green, setup: LobbySetup(variant: "robbins"))
        #expect(made.instanceId == "demo-lobby-2")
        #expect(made.config == GameConfig(players: 1, length: "long", country: "france", variant: "robbins"))
        try await service.join(made.instanceId, color: .blue)
        let two = try await service.game(made.instanceId)
        #expect(two.hasStarted == false)
        #expect(two.lobby?.seats.map(\.color) == [.green, .blue])
        // A variant is only for one player.
        #expect(two.lobby?.config?.variant == nil)
        let one = try await service.leave(made.instanceId, color: .green)
        #expect(one.myColors == [.blue])
        #expect(try await service.configure(made.instanceId, setup: LobbySetup(variant: "robbins!")).setup.variant == "robbins!")
        try await service.start(made.instanceId)
        #expect(try await service.game(made.instanceId).hasStarted)
    }
}
