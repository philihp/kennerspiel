import Foundation
import Testing
@testable import KennerspielKit

@Suite("Town presentation")
struct TownTests {
    let red = try! JSONDecoder().decode(GameSnapshot.self, from: Data(getGameFullFixture.utf8)).state!.players![0]

    @Test func projectsAndInvertsTheIsometricGrid() {
        let iso = Iso(tileWidth: 96, tileHeight: 48)
        let screen = iso.screen(GridPoint(x: 2, y: 1))
        #expect(screen == ScreenPoint(x: 48, y: 72))
        #expect(iso.grid(screen) == GridPoint(x: 2, y: 1))
        #expect(iso.grid(ScreenPoint(x: 50, y: 70)).nearest == LandPoint(col: 2, row: 1))
    }

    @Test func showsOwnedLandAndOneLockedRowAboveAndBelow() {
        let cells = TownLayout.cells(red)
        #expect(cells.count == 9 * 4)
        #expect(Set(cells.map(\.point.row)) == [-1, 0, 1, 2])
        let forest = cells.first { $0.point == LandPoint(col: 2, row: 0) }
        #expect(forest?.tile?.isForest == true)
        #expect(forest?.locked == false)
        #expect(cells.first { $0.point == LandPoint(col: -2, row: 0) }?.locked == true)
        #expect(cells.allSatisfy { $0.point.row == -1 || $0.point.row == 2 ? $0.locked : true })
    }

    @Test func drawsBackToFront() {
        let depths = TownLayout.cells(red).map { $0.point.col + $0.point.row }
        #expect(depths == depths.sorted())
    }

    @Test func findsTheCloisterOffice() {
        #expect(TownLayout.cloisterOffice(red) == LandPoint(col: 4, row: 1))
    }

    @Test func walksAlongTheRoads() {
        let walk = Walk(path: Walk.path(from: GridPoint(x: 0, y: 0), to: LandPoint(col: 2, row: 1)), startTime: 10, speed: 1)
        #expect(walk.path == [GridPoint(x: 0, y: 0), GridPoint(x: 2, y: 0), GridPoint(x: 2, y: 1)])
        #expect(walk.duration == 3)
        #expect(walk.position(at: 9) == GridPoint(x: 0, y: 0))
        #expect(walk.position(at: 11) == GridPoint(x: 1, y: 0))
        #expect(walk.position(at: 12.5) == GridPoint(x: 2, y: 0.5))
        #expect(walk.position(at: 99) == GridPoint(x: 2, y: 1))
        #expect(walk.isWalking(at: 12) && !walk.isWalking(at: 13))
    }

    @Test func aNewWalkStartsWhereTheMonkIs() {
        let walk = Walk(path: [GridPoint(x: 0, y: 0), GridPoint(x: 4, y: 0)], startTime: 0, speed: 1)
        let turned = walk.walking(to: LandPoint(col: 1, row: 2), at: 2)
        #expect(turned.path.first == GridPoint(x: 2, y: 0))
        #expect(turned.destination == GridPoint(x: 1, y: 2))
    }

    @Test func theWispHasTwoLightsOpposite() {
        let lights = Wisp.lights(around: GridPoint(x: 1, y: 1), at: 0)
        #expect(lights.count == 2)
        #expect(abs(lights[0].x + lights[1].x - 2 * 0.65) < 1e-9)
    }

    @Test func choosesACueFromTheCommandText() {
        #expect(Choreography.cue(for: "FELL_TREES 1 0") == .fellTrees(at: LandPoint(col: 1, row: 0)))
        #expect(Choreography.cue(for: "CUT_PEAT 0 0 Jo") == .cutPeat(at: LandPoint(col: 0, row: 0)))
        #expect(Choreography.cue(for: "BUILD G07 3 1") == .build(card: "G07", at: LandPoint(col: 3, row: 1)))
        #expect(Choreography.cue(for: "USE LR2 #2026-11-11T10:00:00Z") == .use(card: "LR2"))
        #expect(Choreography.cue(for: "WORK_CONTRACT G12 Pn") == .writeLetter)
        #expect(Choreography.cue(for: "BUY_DISTRICT 2 HILLS") == .buyLand)
        #expect(Choreography.cue(for: "COMMIT") == Cue.none)
    }

    @Test func findsWhatChangedInTheLand() throws {
        let before = red
        let json = getGameFullFixture.replacingOccurrences(of: #"["P","LFO"],["P","LR2"]"#, with: #"["P"],["P","LR2","PRIR"]"#)
        let after = try JSONDecoder().decode(GameSnapshot.self, from: Data(json.utf8)).state!.players![0]
        let changes = TownDiff.changes(from: before, to: after)
        #expect(changes[LandPoint(col: 1, row: 1)] == [.treesFelled])
        #expect(changes[LandPoint(col: 2, row: 1)] == [.clergyPlaced("PRIR")])
        #expect(changes.count == 2)
    }
}

@Suite("Sign in")
struct OAuthTests {
    let flow = OAuthFlow(issuer: URL(string: "https://kennerspiel.com")!)

    @Test func usesThePKCEExampleOfTheRFC() {
        // RFC 7636 appendix B
        #expect(PKCE.challenge(for: "dBjftJeZ4CVP-mJ92ZhyJ8nBu0kXQdS_8MNo1yKKbF8") == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    }

    @Test func makesTheAuthorizeURL() throws {
        let url = flow.authorizeURL(clientId: "mcp_1", challenge: "ch", state: "st")
        let items = try #require(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems)
        let value = { (name: String) in items.first { $0.name == name }?.value }
        #expect(url.path == "/authorize")
        #expect(value("redirect_uri") == "com.kennerspiel.app:/oauth")
        #expect(value("code_challenge_method") == "S256")
        #expect(flow.callbackScheme == "com.kennerspiel.app")
    }

    @Test func readsTheCallback() throws {
        let good = URL(string: "com.kennerspiel.app:/oauth?code=abc&state=st")!
        #expect(try OAuthFlow.code(from: good, expectedState: "st") == "abc")
        #expect(throws: OAuthError.stateMismatch) { try OAuthFlow.code(from: good, expectedState: "other") }
        let refused = URL(string: "com.kennerspiel.app:/oauth?error=access_denied&state=st")!
        #expect(throws: OAuthError.refused("access_denied")) { try OAuthFlow.code(from: refused, expectedState: "st") }
    }

    @Test func encodesTheTokenForm() throws {
        let request = flow.tokenRequest(clientId: "mcp_1", code: "a/b", verifier: "v")
        let body = String(data: try #require(request.httpBody), encoding: .utf8)
        #expect(body == "grant_type=authorization_code&code=a%2Fb&redirect_uri=com.kennerspiel.app%3A%2Foauth&client_id=mcp_1&code_verifier=v")
    }
}
