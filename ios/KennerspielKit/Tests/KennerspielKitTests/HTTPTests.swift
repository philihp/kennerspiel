import Foundation
import Testing
@testable import KennerspielKit

@Suite("HTTP helpers")
struct HTTPTests {
    func response(_ status: Int) -> HTTPURLResponse {
        HTTPURLResponse(url: site.site, statusCode: status, httpVersion: "HTTP/1.1", headerFields: [:])!
    }

    @Test func encodesTheAddressOfARecordInAQuery() {
        let url = Wire.url(site.site, path: "/api/at/thread", query: [("uri", "at://did:plc:alice/a.b/1"), ("follow", "game")])
        #expect(url.absoluteString == "https://kennerspiel.com/api/at/thread?uri=at%3A%2F%2Fdid%3Aplc%3Aalice%2Fa.b%2F1&follow=game")
    }

    @Test func doesNotMakeTwoSlashes() {
        #expect(Wire.url(URL(string: "https://pds.test/")!, path: "/xrpc/x").absoluteString == "https://pds.test/xrpc/x")
    }

    @Test func encodesAForm() {
        #expect(Wire.formEncode([("a", "b c"), ("redirect_uri", "com.kennerspiel:/oauth")]) == "a=b%20c&redirect_uri=com.kennerspiel%3A%2Foauth")
    }

    @Test func givesTheReasonOfAServer() {
        #expect(Wire.reason(Data(#"{"error":"invalid_grant","error_description":"The code is old."}"#.utf8)) == "The code is old.")
        #expect(Wire.reason(Data(#"{"error":"NotAGame","message":"These commands are not a game."}"#.utf8)) == "These commands are not a game.")
        #expect(Wire.reason(Data(#"{"error":"NotFound"}"#.utf8)) == "NotFound")
        #expect(Wire.reason(Data("no".utf8)) == nil)
    }

    @Test func aReplyThatIsNotOKIsAnError() {
        let refused = (Data(#"{"error":"InvalidRequest","message":"Illegal move"}"#.utf8), response(400))
        #expect(throws: ServerError.refused("Illegal move")) { try Wire.decode(RecordRef.self, refused, what: "a record") }
        #expect(throws: ServerError.http(502)) { try Wire.decode(RecordRef.self, (Data(), response(502)), what: "a record") }
        #expect(throws: ServerError.self) { try Wire.decode(RecordRef.self, (Data("{}".utf8), response(200)), what: "a record") }
    }
}
