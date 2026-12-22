import Foundation
import Observation

/// Where the wisp goes instead of the monk, and until when. For example the Cloister Office for a letter.
public struct WispErrand: Equatable, Sendable {
    public let point: GridPoint
    public let until: Double
}

/// One game on the screen. The server owns the game; this store owns only what the screen shows:
/// the move that the player composes, the walk of the monk, the wisp, and the effects.
@MainActor
@Observable
public final class GameStore {
    public let instanceId: String
    public let tileset: Tileset?
    let service: any GameServing
    let clock: @MainActor () -> Double

    public private(set) var snapshot: GameSnapshot?
    public private(set) var draft = MoveDraft()
    public private(set) var legal = LegalMoves.none
    public private(set) var effects: [SceneEffect] = []
    public private(set) var walk: Walk
    public private(set) var wispErrand: WispErrand?
    /// The seat of the estate on the screen. It is nil for the estate of this player.
    public private(set) var viewedSeat: Seat?
    /// The cells of the estate on the screen, and what to draw for them.
    public private(set) var cells: [EstateCell] = []
    public private(set) var plan = ScenePlan.empty
    public private(set) var sending = false
    public var message: String?

    public init(
        instanceId: String,
        service: any GameServing,
        tileset: Tileset?,
        clock: @escaping @MainActor () -> Double = { Date.timeIntervalSinceReferenceDate }
    ) {
        self.instanceId = instanceId
        self.service = service
        self.tileset = tileset
        self.clock = clock
        walk = Walk.standing(at: Route.stand(at: GameStore.home))
    }

    /// Where the monk stands at the start: in the middle of the heartland.
    public static let home = LandPoint(col: 2, row: 0)

    public var now: Double { clock() }

    /// The estate on the screen.
    public var tableau: Tableau? {
        viewedSeat.flatMap { snapshot?.tableau(of: $0) } ?? snapshot?.myTableau
    }

    /// True if the screen shows the estate of this player. The player composes moves only there.
    public var isHome: Bool { tableau?.seat == snapshot?.myTableau?.seat }
    public var places: [LandPoint: String] { isHome ? Completions.places(legal.completions, after: draft) : [:] }
    public var cards: Set<String> { isHome ? Completions.cards(legal.completions, after: draft) : [] }
    public var canSend: Bool { legal.completions.contains("") && !draft.isEmpty }
    public var seats: [Seat] { snapshot?.state?.players?.compactMap(\.seat) ?? [] }

    // MARK: server

    public func load() async {
        do {
            let next = try await service.game(instanceId)
            let (old, new) = (isHome ? snapshot?.myTableau : nil, next.myTableau)
            snapshot = next
            refreshScene()
            animate(from: old, to: new)
            try await refreshLegal()
        } catch {
            message = error.localizedDescription
        }
    }

    /// Waits for changes on the server (other players, or this player on a different device) and loads them.
    public func follow() async {
        while !Task.isCancelled {
            do {
                let events = try await service.nextEvents(instanceId, timeoutSeconds: 50)
                guard !events.events.isEmpty else { continue }
                events.events.compactMap(\.latestCommand).forEach { play($0) }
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

    public func choose(_ completion: String) async {
        if completion.isEmpty { return await send() }
        await set(draft.appending(completion))
    }

    public func back() async {
        await set(draft.droppingLast())
    }

    func set(_ next: MoveDraft) async {
        draft = next
        do { try await refreshLegal() } catch { message = error.localizedDescription }
    }

    public func send() async {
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

    public func undo() async {
        do {
            try await service.undo(instanceId)
            draft = MoveDraft()
            await load()
        } catch {
            message = error.localizedDescription
        }
    }

    // MARK: town

    /// Shows the estate of a seat. The monk stays on the estate of this player.
    public func view(_ seat: Seat?) {
        viewedSeat = seat == snapshot?.myTableau?.seat ? nil : seat
        refreshScene()
    }

    func refreshScene() {
        cells = tableau.map { Estate.cells($0) } ?? []
        plan = tileset.map { ScenePlanner.plan(cells, tileset: $0) } ?? .empty
    }

    /// Where the monk stands to use a cell: on the lane, in front of the door.
    public func stand(at point: LandPoint) -> GridPoint {
        let entry = cells.first { $0.point == point }
            .flatMap { cell in tileset.flatMap { ScenePlanner.erection(cell, tileset: $0) } }
        return Route.stand(at: point, doorU: entry?.doorU ?? 0.5)
    }

    /// A tap on the town. The monk walks there. If the tap agrees with a legal next token, the draft takes it.
    public func tapped(_ point: LandPoint) async {
        guard let cell = cells.first(where: { $0.point == point }) else { return }
        guard isHome else { return }
        walk = walk.walking(to: stand(at: point), at: now)
        if let token = places[point] { return await choose(token) }
        if let code = cell.land?.erection, cards.contains(code) { return await choose(code) }
        if draft.isEmpty, cell.locked { return await askForPermit(point) }
        if draft.isEmpty, let code = cell.land?.structure { await tryUse(code) }
    }

    /// A tap on locked land starts BUY_DISTRICT or BUY_PLOT, if the server lists it.
    func askForPermit(_ point: LandPoint) async {
        let plot = !Estate.districtCols.contains(point.col)
        let verb = plot ? "BUY_PLOT" : "BUY_DISTRICT"
        guard legal.completions.contains(verb) else { return }
        await set(MoveDraft(tokens: [verb]))
        guard legal.completions.contains(String(point.row)) else { return }
        await set(draft.appending(String(point.row)))
        let side = plot ? (point.col < 0 ? "COAST" : "MOUNTAIN") : nil
        if let side, legal.completions.contains(side) { await set(draft.appending(side)) }
    }

    /// A tap on a building starts USE, if the server lists the building.
    func tryUse(_ code: String) async {
        guard legal.completions.contains("USE") else { return }
        let use = MoveDraft(tokens: ["USE"])
        guard let options = try? await service.legalMoves(instanceId, partial: use.tokens),
              options.completions.contains(code) else { return }
        await set(use.appending(code))
    }

    /// Starts the animation for a command. Only the look depends on this; the state comes from the server.
    func play(_ command: String) {
        guard let home = snapshot?.myTableau else { return }
        let time = now
        switch Choreography.cue(for: command) {
        case let .fellTrees(to), let .cutPeat(to), let .build(_, to):
            walk = walk.walking(to: stand(at: to), at: time)
        case let .use(card):
            guard let point = Estate.find(card, in: home) else { return }
            walk = walk.walking(to: stand(at: point), at: time)
            wispErrand = WispErrand(point: point.grid, until: time + walk.duration + 1.5)
        case .writeLetter:
            guard let office = Estate.cloisterOffice(home) else { return }
            wispErrand = WispErrand(point: office.grid, until: time + 3.2)
            effects.append(SceneEffect(point: office, kind: .letter, start: time + 0.8))
        case .buyLand, .none:
            break
        }
    }

    func animate(from old: Tableau?, to new: Tableau?) {
        guard let old, let new, old.color == new.color else { return }
        let time = now
        let fresh = EstateDiff.changes(from: old, to: new)
            .sorted { $0.key < $1.key }
            .flatMap { point, changes in
                changes.map { change -> SceneEffect in
                    switch change {
                    case .treesFelled: SceneEffect(point: point, kind: .treeFalls, start: time)
                    case .peatCut: SceneEffect(point: point, kind: .peatCut, start: time)
                    case let .built(code): SceneEffect(point: point, kind: .raised(code), start: time)
                    case .opened: SceneEffect(point: point, kind: .seal, start: time)
                    }
                }
            }
        effects = effects.filter { !$0.isOver(at: time) } + fresh
    }

    /// Where the wisp is: at its errand, or with the monk.
    public func wispCentre(at time: Double) -> GridPoint {
        if let errand = wispErrand, time < errand.until { return errand.point }
        return walk.position(at: time)
    }

    /// True while something moves on the screen that is not the wisp.
    public func isBusy(at time: Double) -> Bool {
        walk.isWalking(at: time) || effects.contains { !$0.isOver(at: time) }
    }
}
