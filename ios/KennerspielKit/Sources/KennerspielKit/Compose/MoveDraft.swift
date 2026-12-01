import Foundation

/// A move that the player composes, one token at a time.
/// The server gives the legal next tokens. The client does not know the rules.
public struct MoveDraft: Equatable, Sendable {
    public private(set) var tokens: [String]

    public init(tokens: [String] = []) {
        self.tokens = tokens
    }

    /// A completion can hold more than one token, for example "3 1" for a column and a row.
    public func appending(_ completion: String) -> MoveDraft {
        MoveDraft(tokens: tokens + Self.split(completion))
    }

    public func droppingLast() -> MoveDraft {
        MoveDraft(tokens: Array(tokens.dropLast()))
    }

    /// The command text that goes to `make_move`.
    public var command: String { tokens.joined(separator: " ") }
    public var isEmpty: Bool { tokens.isEmpty }

    static func split(_ completion: String) -> [String] {
        completion.split(whereSeparator: \.isWhitespace).map(String.init)
    }
}

/// What a completion means, so that the screen can show it in the town and not only as a button.
public enum CompletionKind: Equatable, Sendable {
    /// An empty completion: the draft is a complete command.
    case send
    /// A column and a row of the player's landscape, in command coordinates.
    case place(col: Int, row: Int)
    /// A building or landscape card code, for example "G07" or "LR2".
    case card(String)
    /// A row number, for example for BUY_DISTRICT or BUY_PLOT.
    case landRow(Int)
    case word(String)
}

public enum Completions {
    public static func kind(of completion: String, after draft: MoveDraft) -> CompletionKind {
        let parts = MoveDraft.split(completion)
        if parts.isEmpty { return .send }
        if parts.count == 2, let col = Int(parts[0]), let row = Int(parts[1]) { return .place(col: col, row: row) }
        if parts.count == 1, let number = Int(parts[0]), isLandPurchase(draft) { return .landRow(number) }
        if parts.count == 1, isCardCode(parts[0]) { return .card(parts[0]) }
        return .word(completion)
    }

    static func isLandPurchase(_ draft: MoveDraft) -> Bool {
        draft.tokens.count == 1 && ["BUY_DISTRICT", "BUY_PLOT"].contains(draft.tokens[0])
    }

    /// Card codes are a letter and two digits (G07, I23, F40) or L/S, a colour letter and a digit (LR2, SB4), or LMO / LFO.
    static func isCardCode(_ token: String) -> Bool {
        token.range(of: #"^([FGI]\d\d|[LS][RGBW]\d|L(MO|FO))$"#, options: .regularExpression) != nil
    }

    /// The places that the town must mark for the next token.
    public static func places(_ completions: [String], after draft: MoveDraft) -> [LandPoint: String] {
        completions.reduce(into: [:]) { accum, completion in
            if case let .place(col, row) = kind(of: completion, after: draft) {
                accum[LandPoint(col: col, row: row)] = completion
            }
        }
    }

    /// The cards that the town must mark for the next token, for example the buildings that USE can take.
    public static func cards(_ completions: [String], after draft: MoveDraft) -> Set<String> {
        Set(completions.compactMap { completion in
            if case let .card(code) = kind(of: completion, after: draft) { return code }
            return nil
        })
    }
}
