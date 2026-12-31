import Foundation
import Testing
@testable import KennerspielKit

let moveTip = "at://did:plc:alice/com.kennerspiel.ora.move/a002"
let moveParent = "at://did:plc:alice/com.kennerspiel.ora.move/a001"

func created(_ uri: String) -> Scripted {
    .ok(#"{"uri":"\#(uri)","cid":"cid-of-\#(uri)","validationStatus":"unknown"}"#)
}

func ref(_ uri: String) -> JSONValue {
    ["uri": .string(uri), "cid": .string("cid-of-\(uri)")]
}

func threadURL(_ uri: String, follow: Bool = true) -> String {
    Wire.url(site.site, path: "/api/at/thread", query: [("uri", uri)] + (follow ? [("follow", "game")] : [])).absoluteString
}

let createRecordURL = "https://pds.test/xrpc/com.atproto.repo.createRecord"

let rulesURL = Wire.url(site.site, path: "/api/at/rules").absoluteString

let currentRules: Scripted = .ok(#"{"rules":"hathora-et-labora-game@0.22.0"}"#)

@Suite("Games on atproto: the service of the app")
struct PDSGameServiceTests {
    /// A service of an account. One transport answers for the website and for the PDS.
    func makeService(_ transport: ScriptedTransport, did: String = alice, pollSeconds: Double = 0.001) -> PDSGameService {
        let state = ATSessionState(
            identity: ATIdentity(did: did, pds: pdsURL), tokenEndpoint: authServer.tokenEndpoint, key: DPoPKey(),
            accessToken: "access-1", refreshToken: "refresh-1", expiresAt: nil
        )
        let sender = ProofSender(key: state.key, transport: transport, now: { noon })
        let session = ATSession(state: state, client: site, sender: sender, now: { noon })
        return PDSGameService(client: site, session: session, transport: transport, pollSeconds: pollSeconds, now: { noon })
    }

    @Test func decodesTheViewOfAGame() {
        let view = decodeThread(playingThreadFixture)
        #expect(view.root.uri == gameURI)
        #expect(view.tip.uri == moveTip)
        #expect(view.parent?.uri == moveParent)
        #expect(view.commands.last == "USE LR2 Sh")
        #expect(view.colors(of: alice) == [.red])
        #expect(view.colors(of: bob) == [.blue])
        #expect(view.canMove(alice))
        #expect(!view.canMove(bob))
        let mine = view.snapshot(for: alice)
        #expect(mine.instanceId == gameURI)
        #expect(mine.hasStarted)
        #expect(mine.myTurn)
        #expect(mine.myTableau?.seat == .red)
        #expect(!view.snapshot(for: bob).myTurn)
    }

    @Test func decodesTheLobbyOfAGame() {
        let waiting = decodeThread(waitingThreadFixture).lobby(for: bob)
        #expect(waiting.instanceId == gameURI)
        #expect(!waiting.isOwner)
        #expect(waiting.config == GameConfig(players: 2, length: "long", country: "france"))
        #expect(waiting.seats == [LobbySeat(color: .red, isMe: false)])
        #expect(waiting.myColors == [])
        #expect(waiting.freeColors == [.green, .blue, .white])
        #expect(!waiting.canStart)
        let full = decodeThread(fullThreadFixture).lobby(for: alice)
        #expect(full.isOwner)
        #expect(full.seats == [LobbySeat(color: .red, isMe: true), LobbySeat(color: .blue, isMe: false)])
        #expect(full.freeColors == [])
        #expect(full.canStart)
        let snapshot = decodeThread(fullThreadFixture).snapshot(for: alice)
        #expect(!snapshot.hasStarted)
        #expect(snapshot.status == "SETUP")
        #expect(snapshot.lobby == full)
    }

    @Test func readsARecordAddress() {
        #expect(RecordRef.author(of: moveTip) == alice)
        #expect(RecordRef.author(of: "demo-town") == nil)
        #expect(RecordRef.key(of: gameURI) == "000")
    }

    @Test func listsTheGamesOfTheAccount() async throws {
        let transport = ScriptedTransport([.ok(gamesFixture), .ok(gamesFixture)])
        let service = makeService(transport)
        let games = try await service.listMyGames(onlyMyTurn: false)
        #expect(transport.urls.first == "https://kennerspiel.com/api/at/games?did=did%3Aplc%3Aalice")
        #expect(games.map(\.instanceId) == [gameURI, "at://did:plc:alice/com.kennerspiel.ora.game/100"])
        #expect(games.map(\.isLobby) == [false, true])
        #expect(games.first?.myColors == [.red])
        #expect(games.first?.activeColor == .red)
        #expect(games.first?.moveCount == 5)
        #expect(try await service.listMyGames(onlyMyTurn: true).map(\.instanceId) == [gameURI])
    }

    @Test func readsTheMainLineFromTheNewestRecordThatItKnows() async throws {
        let transport = ScriptedTransport([.ok(playingThreadFixture), .ok(gamesFixture), .ok(playingThreadFixture)])
        let service = makeService(transport)
        // The first read knows only the id of the game: the address of its first record.
        let snapshot = try await service.game(gameURI)
        _ = try await service.listMyGames(onlyMyTurn: false)
        _ = try await service.game(gameURI)
        #expect(snapshot.myTurn)
        #expect(transport.urls[0] == threadURL(gameURI))
        #expect(transport.urls[2] == threadURL(moveTip))
        #expect(transport.sent.allSatisfy { $0.value(forHTTPHeaderField: "Authorization") == nil })
    }

    @Test func givesTheReasonWhenTheWebsiteDoesNotFindTheGame() async {
        let transport = ScriptedTransport([.failure(404, #"{"error":"NotFound","message":"The record was not found."}"#)])
        await #expect(throws: ServerError.refused("The record was not found.")) { _ = try await makeService(transport).game(gameURI) }
    }

    @Test func asksTheWebsiteForTheLegalWords() async throws {
        let transport = ScriptedTransport([
            .ok(playingThreadFixture),
            .ok(#"{"partial":["USE"],"partial_is_complete_command":false,"completions":["LR3"],"completions_left_out":0}"#),
        ])
        let legal = try await makeService(transport).legalMoves(gameURI, partial: ["USE"])
        #expect(legal == LegalMoves(myTurn: true, partial: ["USE"], partialIsCompleteCommand: false, completions: ["LR3"]))
        #expect(transport.urls[1] == "https://kennerspiel.com/api/at/completions")
        #expect(transport.bodies == [[
            "commands": ["CONFIG 2 france long", "START 42 R B", "USE LR1", "COMMIT", "USE LR2 Sh"],
            "partial": ["USE"],
        ]])
    }

    @Test func aPlayerWhoCannotMoveHasNoLegalWords() async throws {
        let transport = ScriptedTransport([.ok(playingThreadFixture)])
        let legal = try await makeService(transport, did: bob).legalMoves(gameURI, partial: [])
        #expect(legal == LegalMoves(myTurn: false, partial: [], partialIsCompleteCommand: false, completions: []))
        #expect(transport.sent.count == 1)
    }

    @Test func aMoveIsAReplyToTheLastRecord() async throws {
        let made = "at://did:plc:alice/com.kennerspiel.ora.move/new1"
        let transport = ScriptedTransport([.ok(playingThreadFixture), created(made), .ok(playingThreadFixture)])
        let service = makeService(transport)
        try await service.makeMove(gameURI, command: "COMMIT")
        _ = try await service.game(gameURI)
        #expect(transport.urls == [threadURL(gameURI), createRecordURL, threadURL(made)])
        let write = transport.sent[1]
        #expect(write.httpMethod == "POST")
        #expect(write.value(forHTTPHeaderField: "Authorization") == "DPoP access-1")
        #expect(write.value(forHTTPHeaderField: "DPoP") != nil)
        #expect(transport.bodies == [[
            "repo": .string(alice),
            "collection": "com.kennerspiel.ora.move",
            "record": [
                "$type": "com.kennerspiel.ora.move",
                "command": "COMMIT",
                "createdAt": "2026-12-30T12:00:00.000Z",
                "reply": ["root": ref(gameURI), "parent": ref(moveTip)],
            ],
        ]])
    }

    @Test func aMoveHasItsTimeWhenTheVariantUsesTheTime() async throws {
        let timed = playingThreadFixture.replacingOccurrences(of: #""uses_timestamps":false"#, with: #""uses_timestamps":true"#)
        let transport = ScriptedTransport([.ok(timed), created("at://did:plc:alice/com.kennerspiel.ora.move/new1")])
        try await makeService(transport).makeMove(gameURI, command: "COMMIT")
        #expect(transport.bodies.first?["record"]["command"] == "COMMIT #2026-12-30T12:00:00Z")
    }

    @Test func givesTheReasonWhenThePDSRefusesARecord() async {
        let transport = ScriptedTransport([
            .ok(playingThreadFixture), .failure(403, #"{"error":"ScopeMissingError","message":"Missing required scope"}"#),
        ])
        await #expect(throws: ServerError.refused("Missing required scope")) {
            try await makeService(transport).makeMove(gameURI, command: "COMMIT")
        }
    }

    @Test func aTakeBackGoesToTheRecordBeforeAndWritesNothing() async throws {
        let transport = ScriptedTransport([.ok(playingThreadFixture), .ok(playingThreadFixture)])
        let service = makeService(transport)
        _ = try await service.game(gameURI)
        try await service.undo(gameURI)
        _ = try await service.game(gameURI)
        // The game stays at that record: the read does not follow the main line.
        #expect(transport.urls == [threadURL(gameURI), threadURL(moveParent, follow: false)])
    }

    @Test func aMoveAfterATakeBackGoesBackToTheMainLine() async throws {
        let made = "at://did:plc:alice/com.kennerspiel.ora.move/new1"
        let transport = ScriptedTransport([
            .ok(playingThreadFixture), .ok(playingThreadFixture), created(made), .ok(playingThreadFixture),
        ])
        let service = makeService(transport)
        _ = try await service.game(gameURI)
        try await service.undo(gameURI)
        try await service.makeMove(gameURI, command: "CUT_PEAT 0 0")
        _ = try await service.game(gameURI)
        #expect(transport.urls == [threadURL(gameURI), threadURL(moveParent, follow: false), createRecordURL, threadURL(made)])
    }

    @Test func aPlayerTakesBackOnlyTheirOwnRecord() async {
        let transport = ScriptedTransport([.ok(playingThreadFixture)])
        await #expect(throws: ServerError.self) { try await makeService(transport, did: bob).undo(gameURI) }
        let lobby = ScriptedTransport([.ok(fullThreadFixture)])
        await #expect(throws: ServerError.self) { try await makeService(lobby, did: bob).undo(gameURI) }
    }

    @Test func aNewGameIsAGameRecordAndASeatRecord() async throws {
        let root = "at://did:plc:alice/com.kennerspiel.ora.game/000"
        let seat = "at://did:plc:alice/com.kennerspiel.ora.move/001"
        let transport = ScriptedTransport([currentRules, created(root), created(seat), .ok(waitingThreadFixture)])
        let lobby = try await makeService(transport).createGame(color: .red, players: 2, setup: LobbySetup(length: "short"))
        #expect(transport.urls == [rulesURL, createRecordURL, createRecordURL, threadURL(seat)])
        #expect(transport.bodies == [
            [
                "repo": .string(alice),
                "collection": "com.kennerspiel.ora.game",
                "record": [
                    "$type": "com.kennerspiel.ora.game",
                    "command": "CONFIG 2 france short",
                    "createdAt": "2026-12-30T12:00:00.000Z",
                    "rules": "hathora-et-labora-game@0.22.0",
                ],
            ],
            [
                "repo": .string(alice),
                "collection": "com.kennerspiel.ora.move",
                "record": [
                    "$type": "com.kennerspiel.ora.move",
                    "command": "SEAT R",
                    "createdAt": "2026-12-30T12:00:00.000Z",
                    "reply": ["root": ref(root), "parent": ref(root)],
                ],
            ],
        ])
        #expect(lobby.instanceId == root)
        #expect(lobby.isOwner)
        #expect(lobby.myColors == [.red])
    }

    @Test func aSoloVariantIsInTheFirstRecord() async throws {
        let transport = ScriptedTransport([currentRules, created(gameURI), created(moveTip), .ok(waitingThreadFixture)])
        _ = try await makeService(transport).createGame(color: .green, players: 1, setup: LobbySetup(country: "ireland", variant: "robbins!"))
        #expect(transport.bodies.map { $0["record"]["command"] } == ["CONFIG 1 ireland long robbins!", "SEAT G"])
    }

    @Test func aSeatIsAReplyToTheLastRecordOfTheLobby() async throws {
        let made = "at://did:plc:bob/com.kennerspiel.ora.move/s1"
        let transport = ScriptedTransport([.ok(waitingThreadFixture), created(made)])
        try await makeService(transport, did: bob).join(gameURI, color: .blue)
        let record = transport.bodies.first?["record"] ?? .null
        #expect(transport.bodies.first?["repo"] == .string(bob))
        #expect(record["command"] == "SEAT B")
        #expect(record["reply"] == ["root": ref(gameURI), "parent": ref("at://did:plc:alice/com.kennerspiel.ora.move/001")])
    }

    @Test func aPlayerCannotTakeASeatAfterTheStart() async {
        let transport = ScriptedTransport([.ok(playingThreadFixture)])
        await #expect(throws: ServerError.self) { try await makeService(transport, did: bob).join(gameURI, color: .green) }
        #expect(transport.sent.count == 1)
    }

    @Test func theStartIsTheCommandThatTheWebsiteGives() async throws {
        let transport = ScriptedTransport([.ok(fullThreadFixture), created("at://did:plc:alice/com.kennerspiel.ora.move/s2")])
        try await makeService(transport).start(gameURI)
        #expect(transport.bodies.first?["record"]["command"] == "START 7 R B")
    }

    @Test func theGameDoesNotStartBeforeAllTheSeatsAreTaken() async {
        let transport = ScriptedTransport([.ok(waitingThreadFixture)])
        await #expect(throws: ServerError.self) { try await makeService(transport).start(gameURI) }
        #expect(transport.sent.count == 1)
    }

    @Test func tellsWhenTheGameHasANewLastRecord() async throws {
        let next = playingThreadFixture.replacingOccurrences(
            of: #""tip":{"uri":"at://did:plc:alice/com.kennerspiel.ora.move/a002""#,
            with: #""tip":{"uri":"at://did:plc:bob/com.kennerspiel.ora.move/a003""#
        )
        let transport = ScriptedTransport([.ok(playingThreadFixture), .ok(playingThreadFixture), .ok(next)])
        let service = makeService(transport)
        _ = try await service.game(gameURI)
        let events = try await service.nextEvents(gameURI, timeoutSeconds: 1)
        #expect(!events.timedOut)
        #expect(events.events == [GameEvent(instanceId: gameURI, moveCount: 5, latestCommand: "USE LR2 Sh")])
        #expect(transport.sent.count == 3)
    }

    @Test func tellsWhenNothingChanged() async throws {
        let transport = ScriptedTransport([.ok(playingThreadFixture), .ok(playingThreadFixture)])
        let service = makeService(transport)
        _ = try await service.game(gameURI)
        let events = try await service.nextEvents(gameURI, timeoutSeconds: 0)
        #expect(events.timedOut)
        #expect(events.events.isEmpty)
    }
}
