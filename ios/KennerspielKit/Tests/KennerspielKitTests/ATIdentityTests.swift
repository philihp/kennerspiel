import Foundation
import Testing
@testable import KennerspielKit

let aliceDocument = #"""
{"id":"did:plc:alice","alsoKnownAs":["at://alice.test"],"verificationMethod":[],"service":[{"id":"#atproto_pds","type":"AtprotoPersonalDataServer","serviceEndpoint":"https://pds.test"}]}
"""#

@Suite("atproto sign-in: the account")
struct ATIdentityTests {
    @Test func writesAHandleAsTheNetworkDoes() {
        #expect(ATIdentityWire.normalize("  @Alice.Bsky.Social \n") == "alice.bsky.social")
        #expect(ATIdentityWire.normalize("did:plc:AbC") == "did:plc:AbC")
        #expect(ATIdentityWire.isDID("did:web:example.com"))
        #expect(!ATIdentityWire.isDID("alice.test"))
    }

    @Test func asksTheWebsiteForTheDIDOfAHandle() {
        #expect(ATIdentityWire.resolveHandleURL(site: site.site, handle: "alice.test").absoluteString
            == "https://kennerspiel.com/xrpc/com.atproto.identity.resolveHandle?handle=alice.test")
    }

    @Test func findsTheDocumentOfADID() {
        #expect(ATIdentityWire.documentURL(did: "did:plc:alice")?.absoluteString == "https://plc.directory/did:plc:alice")
        #expect(ATIdentityWire.documentURL(did: "did:web:example.com")?.absoluteString == "https://example.com/.well-known/did.json")
        #expect(ATIdentityWire.documentURL(did: "did:web:example.com%3A8443")?.absoluteString == "https://example.com:8443/.well-known/did.json")
        #expect(ATIdentityWire.documentURL(did: "did:web:example.com%2Fpath") == nil)
        #expect(ATIdentityWire.documentURL(did: "did:key:z6Mk") == nil)
    }

    @Test func readsTheDataServerAndTheHandle() throws {
        let identity = try ATIdentityWire.identity(did: alice, document: Data(aliceDocument.utf8))
        #expect(identity == ATIdentity(did: alice, pds: URL(string: "https://pds.test")!, handle: "alice.test"))
    }

    @Test func theDataServerMustBeHTTPS() {
        let plain = aliceDocument.replacingOccurrences(of: "https://pds.test", with: "http://pds.test")
        #expect(throws: ServerError.self) { try ATIdentityWire.identity(did: alice, document: Data(plain.utf8)) }
        #expect(throws: ServerError.self) { try ATIdentityWire.identity(did: alice, document: Data(#"{"id":"did:plc:alice"}"#.utf8)) }
        #expect(throws: ServerError.self) { try ATIdentityWire.identity(did: alice, document: Data("no".utf8)) }
    }
}
