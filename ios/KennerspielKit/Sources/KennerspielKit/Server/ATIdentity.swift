import Foundation

/// An atproto account: its permanent id (DID), the server that holds its data (PDS), and its name (handle).
public struct ATIdentity: Codable, Equatable, Sendable {
    public let did: String
    public let pds: URL
    public let handle: String?

    public init(did: String, pds: URL, handle: String? = nil) {
        self.did = did
        self.pds = pds
        self.handle = handle
    }
}

/// How the app finds an account. These functions make URLs and read replies. They send nothing.
public enum ATIdentityWire {
    public static let plcDirectory = URL(string: "https://plc.directory")!

    public static func isDID(_ text: String) -> Bool {
        text.hasPrefix("did:plc:") || text.hasPrefix("did:web:")
    }

    /// A handle as the network writes it: no "@", no capital letters.
    public static func normalize(_ account: String) -> String {
        let trimmed = account.trimmingCharacters(in: .whitespacesAndNewlines)
        return isDID(trimmed) ? trimmed : String(trimmed.drop { $0 == "@" }).lowercased()
    }

    /// A handle is a domain name. The app cannot read DNS, thus it asks the website for the DID of a handle.
    public static func resolveHandleURL(site: URL, handle: String) -> URL {
        Wire.url(site, path: "/xrpc/com.atproto.identity.resolveHandle", query: [("handle", handle)])
    }

    /// Where the DID document is. A did:plc is a key of the PLC directory. A did:web is the name of a host.
    public static func documentURL(did: String, plc: URL = plcDirectory) -> URL? {
        if did.hasPrefix("did:plc:") { return Wire.url(plc, path: "/\(did)") }
        guard did.hasPrefix("did:web:"),
              let host = String(did.dropFirst("did:web:".count)).removingPercentEncoding,
              !host.isEmpty, !host.contains("/") else { return nil }
        return URL(string: "https://\(host)/.well-known/did.json")
    }

    struct Resolved: Decodable {
        let did: String
    }

    struct Document: Decodable {
        struct Service: Decodable {
            let id: String
            let type: String
            let serviceEndpoint: String?

            enum CodingKeys: String, CodingKey { case id, type, serviceEndpoint }

            init(from decoder: Decoder) throws {
                let container = try decoder.container(keyedBy: CodingKeys.self)
                id = try container.decodeIfPresent(String.self, forKey: .id) ?? ""
                type = try container.decodeIfPresent(String.self, forKey: .type) ?? ""
                // an endpoint can be an object in a DID document of a different system
                serviceEndpoint = try? container.decode(String.self, forKey: .serviceEndpoint)
            }
        }

        let alsoKnownAs: [String]?
        let service: [Service]?
    }

    /// Reads the PDS and the handle from a DID document. The PDS must be an HTTPS address.
    public static func identity(did: String, document: Data) throws -> ATIdentity {
        let parsed: Document
        do {
            parsed = try JSONDecoder().decode(Document.self, from: document)
        } catch {
            throw ServerError.malformed("the DID document of \(did)")
        }
        let endpoint = parsed.service?
            .first { $0.type == "AtprotoPersonalDataServer" && $0.id.hasSuffix("#atproto_pds") }?
            .serviceEndpoint
        guard let endpoint, let pds = URL(string: endpoint), pds.scheme == "https", pds.host != nil else {
            throw ServerError.refused("The account \(did) has no data server.")
        }
        let handle = parsed.alsoKnownAs?
            .first { $0.hasPrefix("at://") }
            .map { String($0.dropFirst("at://".count)) }
        return ATIdentity(did: did, pds: pds, handle: handle)
    }
}
