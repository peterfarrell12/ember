import Foundation

/// What was shared to Ember from another app, kept in the app group between the share sheet and the app.
/// The share extension puts it there; the app takes it, once, when it next comes forward
/// (EmberSharePlugin, and sharedTake in web/src/app/native.js). One share at a time: a new one replaces the last.
enum EmberShareBox {
    static let group = "group.ie.ember.app"
    private static let key = "share.pending"
    /// The app's own address for "something was shared": the extension opens it, the app asks the box.
    static let appURL = "ie.ember.app://share"

    /// A link, some words, a title and, from Safari, the page's own recipe data (a JSON list of strings).
    static func put(url: String, text: String, title: String, ld: String) {
        let box: [String: Any] = [
            "url": String(url.prefix(600)),
            "text": String(text.prefix(12000)),
            "title": String(title.prefix(300)),
            "ld": ld.count <= 200_000 ? ld : "",
            "at": Date().timeIntervalSince1970 * 1000,
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: box),
            let json = String(data: data, encoding: .utf8)
        else { return }
        UserDefaults(suiteName: group)?.set(json, forKey: key)
    }

    /// What is waiting, removed as it is read. Nil when nothing is, or when it has waited more than a day.
    static func take() -> [String: Any]? {
        guard let defaults = UserDefaults(suiteName: group), let json = defaults.string(forKey: key) else { return nil }
        defaults.removeObject(forKey: key)
        guard let data = json.data(using: .utf8),
            let box = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { return nil }
        let at = box["at"] as? Double ?? 0
        guard Date().timeIntervalSince1970 * 1000 - at < 86_400_000 else { return nil }
        return box
    }
}
