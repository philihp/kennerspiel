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

    @Test func loadsTheSeats() async {
        let store = await lobby(FakeService(lobby: FakeService.lobby(mine: [.red], others: [.green])))
        #expect(store.lobby?.seats.map(\.color) == [.red, .green])
        #expect(store.mySeat == .red)
        #expect(store.seatsLeft == 1)
        #expect(!store.started)
    }

    @Test func aTapOnAFreeSeatTakesIt() async {
        let service = FakeService(lobby: FakeService.lobby(mine: [], others: [.green]))
        let store = await lobby(service)
        await store.tapped(.blue)
        #expect(service.sent == ["join blue"])
        #expect(store.lobby?.myColors == [.blue])
        #expect(!store.busy)
    }

    @Test func aTapOnATakenSeatDoesNothing() async {
        let service = FakeService(lobby: FakeService.lobby(mine: [.red], others: [.green]))
        let store = await lobby(service)
        await store.tapped(.green)
        await store.tapped(.red)
        #expect(service.sent == [])
    }

    @Test func aTapDoesNothingWhenAllTheSeatsAreTaken() async {
        let service = FakeService(lobby: FakeService.lobby(mine: [.red], others: [.green], players: 2))
        let store = await lobby(service)
        await store.tapped(.blue)
        #expect(service.sent == [])
        #expect(store.seatsLeft == 0)
        #expect(store.lobby?.canStart == true)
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
        service.refuse = .refused("That seat is not free.")
        await store.tapped(.blue)
        #expect(store.message == "That seat is not free.")
        #expect(store.lobby?.myColors == [.red])
        #expect(!store.started)
    }

    @Test func theHallListsTheGamesAndMakesANewGame() async {
        let service = FakeService()
        let hall = HallStore(service: service)
        await hall.load()
        #expect(hall.loaded)
        #expect(hall.games.map(\.instanceId) == ["g1"])
        let made = await hall.create(color: .green, players: 1, setup: LobbySetup(variant: "robbins"))
        #expect(made?.myColors == [.green])
        #expect(made?.config?.players == 1)
        #expect(service.sent == ["list", "create green 1 france long robbins"])
        #expect(!hall.busy)
    }

    @Test func theHallOpensAGameFromItsAddress() async {
        let waiting = FakeService(lobby: FakeService.lobby(mine: [], others: [.green]))
        let lobby = await HallStore(service: waiting).open("at://did:plc:bob/com.kennerspiel.ora.game/1")
        #expect(lobby?.hasStarted == false)
        #expect(lobby?.lobby?.freeColors == [.red, .blue, .white])
        let playing = await HallStore(service: FakeService(snapshots: [decodeSnapshot(myTurnFixture)])).open("x")
        #expect(playing?.hasStarted == true)
        let hall = HallStore(service: FakeService())
        #expect(await hall.open("x") == nil)
        #expect(hall.message == "no snapshot")
        #expect(!hall.busy)
    }

    @Test func theHallAsksForANewSignInWhenTheSessionEnded() async {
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
        await #expect(throws: ServerError.self) { try await service.makeMove(DemoService.townId, command: "COMMIT") }
        #expect(try await service.legalMoves(DemoService.townId, partial: []).completions == [])
    }

    @Test func keepsLobbiesInMemory() async throws {
        let service = try demo()
        let made = try await service.createGame(color: .green, players: 2, setup: LobbySetup(length: "short"))
        #expect(made.instanceId == "demo-lobby-2")
        #expect(made.config == GameConfig(players: 2, length: "short", country: "france"))
        #expect(!made.canStart)
        try await service.join(made.instanceId, color: .blue)
        let two = try await service.game(made.instanceId)
        #expect(two.hasStarted == false)
        #expect(two.lobby?.seats.map(\.color) == [.green, .blue])
        #expect(two.lobby?.freeColors == [])
        #expect(two.lobby?.canStart == true)
        // All the seats are taken.
        await #expect(throws: ServerError.self) { try await service.join(made.instanceId, color: .white) }
        try await service.start(made.instanceId)
        #expect(try await service.game(made.instanceId).hasStarted)
    }
}
