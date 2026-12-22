import Foundation

/// What the town shows when a command comes back from the server.
/// It reads only the verb and the arguments of the text, to choose an animation. It does not check rules.
public enum Cue: Equatable, Sendable {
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
        case "BUILD", "SETTLE":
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
    /// The player bought this land: a permit opened it.
    case opened
}

public enum EstateDiff {
    public static func changes(from old: Tableau, to new: Tableau) -> [LandPoint: [LandChange]] {
        let before = Dictionary(uniqueKeysWithValues: Estate.cells(old).map { ($0.point, $0) })
        return Estate.cells(new).reduce(into: [:]) { accum, cell in
            let found = changes(before[cell.point], cell)
            if !found.isEmpty { accum[cell.point] = found }
        }
    }

    static func changes(_ old: EstateCell?, _ new: EstateCell) -> [LandChange] {
        let (was, now) = (old?.land, new.land)
        let found: [LandChange?] = [
            was?.isForest == true && now?.isForest != true ? LandChange.treesFelled : nil,
            was?.isMoor == true && now?.isMoor != true ? LandChange.peatCut : nil,
            now?.structure.flatMap { $0 != was?.structure ? LandChange.built($0) : nil },
            (old?.locked ?? true) && !new.locked ? LandChange.opened : nil,
        ]
        return found.compactMap { $0 }
    }
}

/// A visual effect in the town, for example a tree that falls. It has a start time, so that the view can animate it.
public struct SceneEffect: Identifiable, Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        case treeFalls, peatCut, raised(String), letter, seal
    }

    public let id: UUID
    public let point: LandPoint
    public let kind: Kind
    public let start: Double

    public init(id: UUID = UUID(), point: LandPoint, kind: Kind, start: Double) {
        self.id = id
        self.point = point
        self.kind = kind
        self.start = start
    }

    public var duration: Double { kind == .letter ? 3.2 : 1.6 }

    /// From 0 to 1 while the effect runs, and nil before and after.
    public func progress(at time: Double) -> Double? {
        let t = (time - start) / duration
        return (0 ... 1).contains(t) ? t : nil
    }

    public func isOver(at time: Double) -> Bool { time > start + duration }
}
