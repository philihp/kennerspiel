import CryptoKit
import Foundation
import Testing
@testable import KennerspielKit

@Suite("atproto sign-in: the proof of a request (DPoP)")
struct DPoPTests {
    let key = DPoPKey()
    let url = URL(string: "https://pds.test/xrpc/com.atproto.repo.createRecord?x=1#y")!

    @Test func aProofNamesTheRequestAndTheKey() throws {
        let proof = try key.proof(method: "post", url: url, nonce: "n1", accessToken: "abc", id: "id-1", issuedAt: 1_798_632_000)
        let parts = jwtParts(proof)
        #expect(proof.split(separator: ".").count == 3)
        #expect(parts.count == 2)
        #expect(parts[0]["typ"] == "dpop+jwt")
        #expect(parts[0]["alg"] == "ES256")
        #expect(parts[0]["jwk"] == .object(try key.jwk().mapValues(JSONValue.string)))
        // The proof is for the address with no query and no fragment.
        #expect(parts[1]["htu"] == "https://pds.test/xrpc/com.atproto.repo.createRecord")
        #expect(parts[1]["htm"] == "POST")
        #expect(parts[1]["jti"] == "id-1")
        #expect(parts[1]["iat"] == 1_798_632_000)
        #expect(parts[1]["nonce"] == "n1")
        // SHA-256 of "abc"
        #expect(parts[1]["ath"] == "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0")
    }

    @Test func aProofWithNoTokenAndNoNonceLeavesThemOut() throws {
        let parts = jwtParts(try key.proof(method: "GET", url: url, nonce: nil, accessToken: nil, id: "id-2", issuedAt: 5))
        #expect(parts[1]["nonce"] == .null)
        #expect(parts[1]["ath"] == .null)
    }

    @Test func thePublicKeyHasNoPrivatePart() throws {
        let jwk = try key.jwk()
        #expect(Set(jwk.keys) == ["kty", "crv", "x", "y"])
        #expect(jwk["kty"] == "EC")
        #expect(jwk["crv"] == "P-256")
    }

    @Test func theSignatureIsOfTheKeyInTheProof() throws {
        let proof = try key.proof(method: "POST", url: url, nonce: nil, accessToken: nil, id: "id-3", issuedAt: 5)
        let texts = proof.split(separator: ".").map(String.init)
        let jwk = try key.jwk()
        let x = try #require(base64URLData(jwk["x"] ?? ""))
        let y = try #require(base64URLData(jwk["y"] ?? ""))
        let publicKey = try P256.Signing.PublicKey(rawRepresentation: x + y)
        let signature = try P256.Signing.ECDSASignature(rawRepresentation: try #require(base64URLData(texts[2])))
        #expect(signature.rawRepresentation.count == 64)
        #expect(publicKey.isValidSignature(signature, for: Data("\(texts[0]).\(texts[1])".utf8)))
    }

    @Test func aSavedKeyMakesTheSamePublicKey() throws {
        let saved = try JSONDecoder().decode(DPoPKey.self, from: JSONEncoder().encode(key))
        #expect(saved == key)
        #expect(try saved.jwk() == key.jwk())
    }

    func nonce(of request: URLRequest) -> JSONValue {
        jwtParts(request.value(forHTTPHeaderField: "DPoP") ?? "")[safe: 1]?["nonce"] ?? .null
    }

    @Test func triesAgainWithTheNonceOfAnAuthorizationServer() async throws {
        let transport = ScriptedTransport([
            .failure(400, #"{"error":"use_dpop_nonce"}"#, headers: ["DPoP-Nonce": "n1"]),
            .ok("{}", headers: ["DPoP-Nonce": "n2"]),
            .ok("{}"),
        ])
        let sender = ProofSender(key: key, transport: transport, now: { noon })
        let reply = try await sender.send(Wire.form(URL(string: "https://auth.test/oauth/par")!, [("a", "b")]))
        _ = try await sender.send(Wire.get(URL(string: "https://auth.test/oauth/token")!))
        #expect(reply.1.statusCode == 200)
        #expect(transport.sent.map(nonce(of:)) == [.null, "n1", "n2"])
        #expect(transport.sent[0].value(forHTTPHeaderField: "Authorization") == nil)
    }

    @Test func triesAgainWithTheNonceOfAPDS() async throws {
        let transport = ScriptedTransport([
            .failure(401, "{}", headers: ["DPoP-Nonce": "p1", "WWW-Authenticate": #"DPoP error="use_dpop_nonce""#]),
            .ok("{}"),
        ])
        let sender = ProofSender(key: key, transport: transport, now: { noon })
        let reply = try await sender.send(Wire.get(url), accessToken: "abc")
        #expect(reply.1.statusCode == 200)
        #expect(transport.sent.map(nonce(of:)) == [.null, "p1"])
        #expect(transport.sent[1].value(forHTTPHeaderField: "Authorization") == "DPoP abc")
    }

    @Test func keepsOneNonceForEachServer() async throws {
        let transport = ScriptedTransport([.ok("{}", headers: ["DPoP-Nonce": "a1"]), .ok("{}"), .ok("{}")])
        let sender = ProofSender(key: key, transport: transport, now: { noon })
        _ = try await sender.send(Wire.get(URL(string: "https://auth.test/a")!))
        _ = try await sender.send(Wire.get(URL(string: "https://pds.test/b")!))
        _ = try await sender.send(Wire.get(URL(string: "https://auth.test/c")!))
        #expect(transport.sent.map(nonce(of:)) == [.null, .null, "a1"])
    }

    @Test func doesNotTryAgainForADifferentError() async throws {
        let transport = ScriptedTransport([.failure(400, #"{"error":"invalid_grant"}"#)])
        let sender = ProofSender(key: key, transport: transport, now: { noon })
        let reply = try await sender.send(Wire.get(url))
        #expect(reply.1.statusCode == 400)
        #expect(transport.sent.count == 1)
    }
}
