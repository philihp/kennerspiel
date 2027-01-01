import Foundation

/// What the app asks of the network. Each move is one text command, for example "USE LR2" or "BUILD G07 3 1".
/// The app holds no rules: a server with the game engine gives the state and the legal moves.
/// The id of a game is the AT-URI of its first record.
public protocol GameServing: Sendable {
    func listMyGames(onlyMyTurn: Bool) async throws -> [GameListing]
    func game(_ instanceId: String) async throws -> GameSnapshot
    func legalMoves(_ instanceId: String, partial: [String]) async throws -> LegalMoves
    /// Writes one command as a reply to the last record of the game.
    func makeMove(_ instanceId: String, command: String) async throws
    /// Takes back the last record of this player. The next move of the player starts a new line of the game.
    func undo(_ instanceId: String) async throws
    /// Waits until the game changes or the time ends.
    func nextEvents(_ instanceId: String, timeoutSeconds: Int) async throws -> GameEvents

    /// Makes a new game for a number of players, and takes a seat in its lobby.
    /// The number of players and the mode cannot change after this.
    func createGame(color: Seat, players: Int, setup: LobbySetup) async throws -> Lobby
    func join(_ instanceId: String, color: Seat) async throws
    func start(_ instanceId: String) async throws
}
