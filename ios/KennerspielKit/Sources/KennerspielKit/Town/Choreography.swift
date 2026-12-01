import Foundation

/// What the town shows when a command comes back from the server.
/// It reads only the verb and the arguments of the text, to choose an animation. It does not check rules.
public enum Cue: Equatable, Sendable {
    case walk(to: LandPoint)
    case fellTrees(at: LandPoint)
    case cutPeat(at: LandPoint)
    case build(card: String, at: LandPoint)
    case use(card: String)
    /// Work contracts and extra actions: the wisp goes into the Cloister Office and writes a letter.
    case writeLetter
    case buyLand
    case none
}

public enum Choreography {
    public static func cue(for command: String) -> Cue {
        let tokens = MoveDraft.split(stripComment(command))
        guard let verb = tokens.first else { return .none }
        let point = { (col: Int, row: Int) -> LandPoint? in
            guard tokens.indices.contains(row), let c = Int(tokens[col]), let r = Int(tokens[row]) else { return nil }
            return LandPoint(col: c, row: r)
        }
        switch verb {
        case "FELL_TREES": return point(1, 2).map(Cue.fellTrees) ?? .none
        case "CUT_PEAT": return point(1, 2).map(Cue.cutPeat) ?? .none
        case "BUILD":
            guard tokens.count >= 4, let at = point(2, 3) else { return .none }
            return .build(card: tokens[1], at: at)
        case "SETTLE":
            guard tokens.count >= 4, let at = point(2, 3) else { return .none }
            return .build(card: tokens[1], at: at)
        case "USE": return tokens.count >= 2 ? .use(card: tokens[1]) : .none
        case "WORK_CONTRACT", "WITH_PRIOR", "WITH_LAYBROTHER": return .writeLetter
        case "BUY_DISTRICT", "BUY_PLOT": return .buyLand
        default: return .none
        }
    }

    /// "#" starts a comment, for example the timestamp of the Robbins variant.
    public static func stripComment(_ command: String) -> String {
        String(command.prefix { $0 != "#" })
    }
}

/// What changed in a landscape between two snapshots. The town animates these changes.
public enum LandChange: Equatable, Sendable {
    case treesFelled
    case peatCut
    case built(String)
    case clergyPlaced(String)
    case clergyReturned(String)
}

public enum TownDiff {
    public static func changes(from old: Tableau, to new: Tableau) -> [LandPoint: [LandChange]] {
        let points = Set(TownLayout.cells(old).map(\.point)).union(TownLayout.cells(new).map(\.point))
        return points.reduce(into: [:]) { accum, point in
            let found = changes(TownLayout.tile(old, point), TownLayout.tile(new, point))
            if !found.isEmpty { accum[point] = found }
        }
    }

    static func changes(_ old: Tile?, _ new: Tile?) -> [LandChange] {
        let found: [LandChange?] = [
            old?.isForest == true && new?.isForest != true ? LandChange.treesFelled : nil,
            old?.isMoor == true && new?.isMoor != true ? LandChange.peatCut : nil,
            new?.structure.flatMap { $0 != old?.structure ? LandChange.built($0) : nil },
            new?.clergy.flatMap { $0 != old?.clergy ? LandChange.clergyPlaced($0) : nil },
            old?.clergy.flatMap { $0 != new?.clergy ? LandChange.clergyReturned($0) : nil },
        ]
        return found.compactMap { $0 }
    }
}
