import Foundation
@testable import KennerspielKit

// Replies of the website, made with the code of the website (web/src/atproto/view.ts) from its test games.
// alice made the game for 2 players and is red. bob is blue.

/// `GET /api/at/thread`: alice has a seat, and one seat is free.
let waitingThreadFixture = #"""
{"uri":"at://did:plc:alice/com.kennerspiel.ora.move/001","root":{"uri":"at://did:plc:alice/com.kennerspiel.ora.game/000","cid":"cid-of-at://did:plc:alice/com.kennerspiel.ora.game/000"},"tip":{"uri":"at://did:plc:alice/com.kennerspiel.ora.move/001","cid":"cid-of-at://did:plc:alice/com.kennerspiel.ora.move/001"},"parent":{"uri":"at://did:plc:alice/com.kennerspiel.ora.game/000","cid":"cid-of-at://did:plc:alice/com.kennerspiel.ora.game/000"},"updated_at":"2026-12-30T00:00:01.001Z","phase":"lobby","config":{"players":2,"country":"france","length":"long"},"seats":[{"color":"R","did":"did:plc:alice"}],"movers":[],"commands":["CONFIG 2 france long"],"uses_timestamps":false,"lobby":{"free_colors":["G","B","W"],"seat_commands":["SEAT G","SEAT B","SEAT W"],"can_start":[]},"replies":[],"tips":[]}
"""#

/// `GET /api/at/thread`: the two seats are taken, thus a player with a seat can start the game.
let fullThreadFixture = #"""
{"uri":"at://did:plc:bob/com.kennerspiel.ora.move/002","root":{"uri":"at://did:plc:alice/com.kennerspiel.ora.game/000","cid":"cid-of-at://did:plc:alice/com.kennerspiel.ora.game/000"},"tip":{"uri":"at://did:plc:bob/com.kennerspiel.ora.move/002","cid":"cid-of-at://did:plc:bob/com.kennerspiel.ora.move/002"},"parent":{"uri":"at://did:plc:alice/com.kennerspiel.ora.move/001","cid":"cid-of-at://did:plc:alice/com.kennerspiel.ora.move/001"},"updated_at":"2026-12-30T00:00:01.002Z","phase":"lobby","config":{"players":2,"country":"france","length":"long"},"seats":[{"color":"R","did":"did:plc:alice"},{"color":"B","did":"did:plc:bob"}],"movers":[],"commands":["CONFIG 2 france long"],"uses_timestamps":false,"lobby":{"free_colors":[],"seat_commands":[],"can_start":["did:plc:alice","did:plc:bob"],"start_command":"START 7 R B"},"replies":[],"tips":[]}
"""#

/// `GET /api/at/thread`: the game after START, USE LR1, COMMIT, USE LR2 Sh. It is the turn of alice.
let playingThreadFixture = #"""
{"uri":"at://did:plc:alice/com.kennerspiel.ora.move/a002","root":{"uri":"at://did:plc:alice/com.kennerspiel.ora.game/000","cid":"cid-of-at://did:plc:alice/com.kennerspiel.ora.game/000"},"tip":{"uri":"at://did:plc:alice/com.kennerspiel.ora.move/a002","cid":"cid-of-at://did:plc:alice/com.kennerspiel.ora.move/a002"},"parent":{"uri":"at://did:plc:alice/com.kennerspiel.ora.move/a001","cid":"cid-of-at://did:plc:alice/com.kennerspiel.ora.move/a001"},"updated_at":"2026-12-30T00:00:01.a002Z","phase":"playing","config":{"players":2,"country":"france","length":"long"},"seats":[{"color":"R","did":"did:plc:alice"},{"color":"B","did":"did:plc:bob"}],"movers":["did:plc:alice"],"active_color":"R","commands":["CONFIG 2 france long","START 42 R B","USE LR1","COMMIT","USE LR2 Sh"],"uses_timestamps":false,"state":{"status":"PLAYING","config":{"players":2,"length":"long","country":"france"},"rondel":{"pointingBefore":1,"grain":0,"peat":0,"sheep":1,"clay":1,"coin":0,"wood":0,"joker":0},"players":[{"landscapeOffset":0,"wonders":0,"peat":1,"penny":1,"clay":3,"wood":1,"grain":1,"sheep":3,"stone":0,"flour":0,"grape":0,"nickel":0,"malt":0,"coal":0,"book":0,"ceramic":0,"whiskey":0,"straw":0,"meat":0,"ornament":0,"bread":0,"wine":0,"beer":0,"reliquary":0,"color":"R","landscape":[[[],[],["P","LMO"],["P","LFO"],["P","LFO"],["P"],["H","LR1","LB1R"],[],[]],[[],[],["P","LMO"],["P","LFO"],["P","LR2","LB2R"],["P"],["P","LR3"],[],[]]],"clergy":["PRIR"],"settlements":["SR1","SR2","SR3","SR4"]},{"landscapeOffset":0,"wonders":0,"peat":1,"penny":1,"clay":1,"wood":1,"grain":1,"sheep":1,"stone":0,"flour":0,"grape":0,"nickel":0,"malt":0,"coal":0,"book":0,"ceramic":0,"whiskey":0,"straw":0,"meat":0,"ornament":0,"bread":0,"wine":0,"beer":0,"reliquary":0,"color":"B","landscape":[[[],[],["P","LMO"],["P","LFO"],["P","LFO"],["P"],["H","LB1"],[],[]],[[],[],["P","LMO"],["P","LFO"],["P","LB2"],["P"],["P","LB3"],[],[]]],"clergy":["LB1B","LB2B","PRIB"],"settlements":["SB1","SB2","SB3","SB4"]}],"wonders":8,"frame":{"next":3,"round":1,"startingPlayer":0,"settlementRound":"S","currentPlayerIndex":0,"activePlayerIndex":0,"neutralBuildingPhase":false,"bonusRoundPlacement":false,"mainActionUsed":true,"bonusActions":[],"canBuyLandscape":true,"unusableBuildings":[],"usableBuildings":[],"nextUse":"any"},"buildings":["G02","F04","F05","G07","F08","F11","G12"],"plotPurchasePrices":[3,4,4,5,5,5,6,6,7],"districtPurchasePrices":[2,3,4,4,5,5,6,7,8]},"score":[{"goods":0,"economic":0,"settlements":[],"total":0},{"goods":0,"economic":0,"settlements":[],"total":0}],"partial":[],"partial_is_complete_command":false,"completions":["CONVERT","COMMIT"],"completions_left_out":0,"replies":[],"tips":[]}
"""#

/// `GET /api/at/games` for alice: the game above, and a solo game that did not start.
let gamesFixture = #"""
{"games":[{"instance_id":"at://did:plc:alice/com.kennerspiel.ora.game/000","tip":"at://did:plc:alice/com.kennerspiel.ora.move/a002","my_colors":["red"],"status":"PLAYING","active_color":"red","my_turn":true,"move_count":5,"updated_at":"2026-12-30T00:00:01.a002Z"},{"instance_id":"at://did:plc:alice/com.kennerspiel.ora.game/100","tip":"at://did:plc:alice/com.kennerspiel.ora.move/101","my_colors":["red"],"status":"SETUP","my_turn":false,"move_count":1,"updated_at":"2026-12-30T00:00:01.101Z"}]}
"""#

let alice = "did:plc:alice"
let bob = "did:plc:bob"
let gameURI = "at://did:plc:alice/com.kennerspiel.ora.game/000"

func decodeThread(_ json: String) -> ThreadView {
    try! JSONDecoder().decode(ThreadView.self, from: Data(json.utf8))
}
