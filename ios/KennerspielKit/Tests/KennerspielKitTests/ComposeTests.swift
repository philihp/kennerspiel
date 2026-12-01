import Testing
@testable import KennerspielKit

@Suite("Compose a move from completions")
struct ComposeTests {
    @Test func splitsACompletionIntoTokens() {
        let draft = MoveDraft().appending("FELL_TREES").appending("1 0")
        #expect(draft.tokens == ["FELL_TREES", "1", "0"])
        #expect(draft.command == "FELL_TREES 1 0")
        #expect(draft.droppingLast().tokens == ["FELL_TREES", "1"])
    }

    @Test func anEmptyCompletionSends() {
        #expect(MoveDraft().appending("").tokens == [])
        #expect(Completions.kind(of: "", after: MoveDraft(tokens: ["COMMIT"])) == .send)
    }

    @Test func knowsPlacesCardsAndRows() {
        let none = MoveDraft()
        #expect(Completions.kind(of: "3 -1", after: none) == .place(col: 3, row: -1))
        #expect(Completions.kind(of: "G07", after: none) == .card("G07"))
        #expect(Completions.kind(of: "LR2", after: none) == .card("LR2"))
        #expect(Completions.kind(of: "SB4", after: none) == .card("SB4"))
        #expect(Completions.kind(of: "USE", after: none) == .word("USE"))
        #expect(Completions.kind(of: "2", after: MoveDraft(tokens: ["BUY_DISTRICT"])) == .landRow(2))
        #expect(Completions.kind(of: "ShGn", after: MoveDraft(tokens: ["USE", "G12"])) == .word("ShGn"))
    }

    @Test func mapsPlacesForTheTown() {
        let draft = MoveDraft(tokens: ["FELL_TREES"])
        let places = Completions.places(["1 0", "2 1", "Jo"], after: draft)
        #expect(places == [LandPoint(col: 1, row: 0): "1 0", LandPoint(col: 2, row: 1): "2 1"])
        #expect(Completions.cards(["LR2", "G07", ""], after: MoveDraft(tokens: ["USE"])) == ["LR2", "G07"])
    }
}
