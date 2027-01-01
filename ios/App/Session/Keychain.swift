import Foundation
import KennerspielKit
import Security

enum Keychain {
    /// The session of the atproto account: its tokens, and the key that signs the proofs of the requests.
    static let sessionKey = "atproto-session"
    static let service = "com.kennerspiel.app"

    static func readSession() -> ATSessionState? {
        read(sessionKey).flatMap { try? JSONDecoder().decode(ATSessionState.self, from: Data($0.utf8)) }
    }

    static func write(session: ATSessionState) {
        (try? JSONEncoder().encode(session)).flatMap { String(data: $0, encoding: .utf8) }.map { write($0, for: sessionKey) }
    }

    static func query(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key]
    }

    static func read(_ key: String) -> String? {
        var item: CFTypeRef?
        let search = query(key).merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]) { $1 }
        guard SecItemCopyMatching(search as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func write(_ value: String, for key: String) {
        delete(key)
        let add = query(key).merging([
            kSecValueData as String: Data(value.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
        ]) { $1 }
        SecItemAdd(add as CFDictionary, nil)
    }

    static func delete(_ key: String) {
        SecItemDelete(query(key) as CFDictionary)
    }
}
