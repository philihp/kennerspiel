import Foundation
import KennerspielKit
import Observation

/// A visual effect in the town, for example a tree that falls. It has a start time, so that the view can animate it.
struct TownEffect: Identifiable, Equatable {
    enum Kind: Equatable {
        case treeFalls, peatCut, raised(String), letter, seal
    }

    let id = UUID()
    let point: LandPoint
    let kind: Kind
    let start: Double
    var duration: Double { kind == .letter ? 3.2 : 1.6 }

    func progress(at time: Double) -> Double? {
        let t = (time - start) / duration
        return (0 ... 1).contains(t) ? t : nil
    }
}

/// One game on the screen. The server owns the game; this model owns only what the screen shows.
@MainActor
@Observable
final class GameModel {
    let instanceId: String
    let service: GameService

    private(set) var snapshot: GameSnapshot?
    private(set) var draft = MoveDraft()
    private(set) var legal = LegalMoves(myTurn: false, partial: [], partialIsCompleteCommand: false, completions: [])
    private(set) var effects: [TownEffect] = []
    private(set) var walk = Walk.standing(at: GridPoint(x: 1, y: 0))
    /// Where the wisp goes instead of the monk, and until when. For example the Cloister Office for a letter.
    private(set) var wispErrand: (point: LandPoint, until: Double)?
    var message: String?
    var sending = false

    init(instanceId: String, service: GameService) {
        self.instanceId = instanceId
        self.service = service
    }

    static var now: Double { Date.timeIntervalSinceReferenceDate }

    var tableau: Tableau? { snapshot?.myTableau }
    var cells: [TownCell] { tableau.map(TownLayout.cells) ?? [] }
    var places: [LandPoint: String] { Completions.places(legal.completions, after: draft) }
    var cards: Set<String> { Completions.cards(legal.completions, after: draft) }
    var canSend: Bool { legal.completions.contains("") && !draft.isEmpty }

    // MARK: server

    func load() async {
        do {
            let next = try await service.game(instanceId)
            animate(from: tableau, to: next.myTableau)
            snapshot = next
            try await refreshLegal()
        } catch {
            message = error.localizedDescription
        }
    }

    /// Waits for changes on the server (other players, or this player on another device) and loads them.
    func follow() async {
        while !Task.isCancelled {
            do {
                let events = try await service.nextEvents(instanceId)
                guard !events.events.isEmpty else { continue }
                events.events.compactMap(\.latestCommand).forEach(play)
                draft = MoveDraft()
                await load()
            } catch {
                try? await Task.sleep(for: .seconds(5))
            }
        }
    }

    func refreshLegal() async throws {
        guard snapshot?.myTurn == true else {
            legal = LegalMoves(myTurn: false, partial: draft.tokens, partialIsCompleteCommand: false, completions: [])
            return
        }
        legal = try await service.legalMoves(instanceId, partial: draft.tokens)
    }

    func choose(_ completion: String) async {
        if completion.isEmpty { return await send() }
        await set(draft.appending(completion))
    }

    func back() async {
        await set(draft.droppingLast())
    }

    func set(_ next: MoveDraft) async {
        draft = next
        do { try await refreshLegal() } catch { message = error.localizedDescription }
    }

    func send() async {
        guard canSend else { return }
        let command = draft.command
        sending = true
        defer { sending = false }
        do {
            try await service.makeMove(instanceId, command: command)
            play(command)
            draft = MoveDraft()
            await load()
        } catch {
            message = error.localizedDescription
        }
    }

    func undo() async {
        do {
            try await service.undo(instanceId)
            draft = MoveDraft()
            await load()
        } catch {
            message = error.localizedDescription
        }
    }

    // MARK: town

    /// A tap on the town. The monk walks there. If the tap matches a legal next token, the draft takes it.
    func tapped(_ point: LandPoint) async {
        walk = walk.walking(to: point, at: Self.now)
        if let token = places[point] { return await choose(token) }
        guard let cell = cells.first(where: { $0.point == point }) else { return }
        if let code = cell.tile?.erection, cards.contains(code) { return await choose(code) }
        if draft.isEmpty, cell.locked { return await askForPermit(point) }
        if draft.isEmpty, let code = cell.tile?.structure { await tryUse(code) }
    }

    /// A tap on locked land starts BUY_DISTRICT or BUY_PLOT, if the server lists it.
    private func askForPermit(_ point: LandPoint) async {
        let plot = !(0 ... 4).contains(point.col)
        let verb = plot ? "BUY_PLOT" : "BUY_DISTRICT"
        guard legal.completions.contains(verb) else { return }
        await set(MoveDraft(tokens: [verb]))
        guard legal.completions.contains(String(point.row)) else { return }
        await set(draft.appending(String(point.row)))
        let side = plot ? (point.col < 0 ? "COAST" : "MOUNTAIN") : nil
        if let side, legal.completions.contains(side) { await set(draft.appending(side)) }
    }

    /// A tap on a building starts USE, if the server lists the building.
    private func tryUse(_ code: String) async {
        guard legal.completions.contains("USE") else { return }
        let use = MoveDraft(tokens: ["USE"])
        guard let options = try? await service.legalMoves(instanceId, partial: use.tokens),
              options.completions.contains(code) else { return }
        await set(use.appending(code))
    }

    /// Start the animation for a command. Only the look depends on this; the state comes from the server.
    private func play(_ command: String) {
        let now = Self.now
        switch Choreography.cue(for: command) {
        case let .walk(to), let .fellTrees(to), let .cutPeat(to), let .build(_, to):
            walk = walk.walking(to: to, at: now)
        case let .use(card):
            if let tableau, let point = TownLayout.find(card, in: tableau) {
                walk = walk.walking(to: point, at: now)
                wispErrand = (point, now + 2)
            }
        case .writeLetter:
            if let tableau, let office = TownLayout.cloisterOffice(tableau) {
                wispErrand = (office, now + 3.2)
                effects.append(TownEffect(point: office, kind: .letter, start: now + 0.8))
            }
        case .buyLand, .none:
            break
        }
    }

    private func animate(from old: Tableau?, to new: Tableau?) {
        guard let old, let new, old.color == new.color else { return }
        let now = Self.now
        let fresh = TownDiff.changes(from: old, to: new).flatMap { point, changes in
            changes.compactMap { change -> TownEffect? in
                switch change {
                case .treesFelled: TownEffect(point: point, kind: .treeFalls, start: now)
                case .peatCut: TownEffect(point: point, kind: .peatCut, start: now)
                case let .built(code): TownEffect(point: point, kind: .raised(code), start: now)
                case .clergyPlaced, .clergyReturned: nil
                }
            }
        }
        let opened = Set(TownLayout.cells(new).filter { !$0.locked }.map(\.point))
            .subtracting(TownLayout.cells(old).filter { !$0.locked }.map(\.point))
            .map { TownEffect(point: $0, kind: .seal, start: now) }
        effects = effects.filter { $0.progress(at: now) != nil || $0.start > now } + fresh + opened
    }

    func wispTarget(at time: Double) -> GridPoint? {
        guard let errand = wispErrand, time < errand.until else { return nil }
        return errand.point.grid
    }
}
