import Foundation

/// What the iPhone app tells the watch, and the session as the watch holds it. The JavaScript side is
/// web/src/app/watch.js (watchPayload); the two must agree, and `version` goes up with `WATCH_V` there
/// (web/test/watch.test.mjs fails when a field the app sends is missing here).
enum EmberWatch {
    static let version = 1
}

/// One set: a weight in kilos and a count (reps, or seconds for a hold), each 0 when nothing was entered.
struct WSet: Codable, Hashable {
    var w: Double
    var r: Double
    var done: Bool
}

/// One exercise of the session.
struct WItem: Codable, Hashable {
    var ex: String
    var n: String
    var reps: String
    var rest: Int
    var ss: Int
    var tip: String
    var hi: Int
    var u: String
    var wt: Bool
    var sets: [WSet]

    var doneCount: Int { sets.filter { $0.done }.count }
    var finished: Bool { doneCount == sets.count }
}

/// A rest that is counting down: when it ends (milliseconds since 1970) and how long it was set for.
struct WTimer: Codable, Hashable {
    var end: Double
    var total: Int
    var label: String

    var endDate: Date { Date(timeIntervalSince1970: end / 1000) }
}

/// The session a tap on Start would begin.
struct WPlan: Codable, Hashable {
    var name: String
    var progId: String
    var pd: Int
    var items: [WItem]
}

/// The session under way on the phone. `ack` is the last thing from the watch the phone has taken in.
struct WLive: Codable {
    var start: Double
    var name: String
    var kind: String
    var progId: String
    var pd: Int
    var items: [WItem]
    var timer: WTimer?
    var ack: Int
}

/// The last session the phone finished or discarded.
struct WEnded: Codable {
    var start: Double
    var kept: Bool
}

struct WPayload: Codable {
    var v: Int
    var at: Double
    var on: Bool
    var plan: WPlan?
    var live: WLive?
    var ended: WEnded?
}

/// The session as the watch holds it. `led` is true when it was started on the wrist; `known` once the
/// phone has said it has the same session.
struct WSession: Codable {
    var start: Double
    var name: String
    var kind: String
    var progId: String
    var pd: Int
    var items: [WItem]
    var timer: WTimer?
    var led: Bool
    var known: Bool

    var startDate: Date { Date(timeIntervalSince1970: start / 1000) }
    var setsDone: Int { items.reduce(0) { $0 + $1.doneCount } }
    var allDone: Bool { !items.isEmpty && items.allSatisfy { $0.finished } }

    /// The exercise in hand: the first with a set still to do.
    var current: Int? { items.firstIndex { !$0.finished } }
}

/// What is shown once a session is finished on the wrist.
struct WSummary: Codable {
    var name: String
    var minutes: Int
    var sets: Int
    var hr: Int
    var hx: Int
    var saved: Bool
}

enum WFormat {
    /// 82.5 as "82.5", 80 as "80".
    static func amount(_ v: Double) -> String {
        v == v.rounded() ? String(Int(v)) : String(format: "%.1f", v)
    }

    /// The count's unit in words: reps, seconds or minutes.
    static func unit(_ u: String) -> String {
        u == "s" ? "seconds" : u == "min" ? "minutes" : "reps"
    }
}
