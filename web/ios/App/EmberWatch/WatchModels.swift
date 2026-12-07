import Foundation

/// What the iPhone app tells the watch, and the session as the watch holds it. The JavaScript side is
/// web/src/app/watch.js (watchPayload); the two must agree, and `version` goes up with `WATCH_V` there
/// (web/test/watch.test.mjs fails when a field the app sends is missing here).
enum EmberWatch {
    static let version = 3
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

/// A habit that can be ticked on the wrist: a tick, or an amount to reach in the day (`v` of `of`, by `step`).
struct WHabit: Codable, Hashable {
    var id: String
    var t: String
    var k: String
    var done: Bool
    var v: Double
    var of: Double
    var step: Double
    var u: String
}

/// A fast: running since `start` (milliseconds since 1970) when `on`, with its goal in hours.
struct WFast: Codable, Hashable {
    var on: Bool
    var start: Double
    var goal: Int
}

/// The day's quick logging: water in millilitres against its target, the habits, the fast and the last
/// weigh-in. For the watch face it also has calories eaten against the day's budget and the streak (`kept`
/// once today is logged). `ack` and `ackAt` say how far the phone has got with what was logged here.
struct WDay: Codable, Hashable {
    var d: String
    var eaten: Int
    var target: Int
    var streak: Int
    var kept: Bool
    var water: Int
    var waterT: Int
    var step: Int
    var habits: [WHabit]
    var fast: WFast
    var kg: Double
    var ack: Int
    var ackAt: Double

    var habitsDone: Int { habits.filter { $0.done }.count }
}

struct WPayload: Codable {
    var v: Int
    var at: Double
    var on: Bool
    var plan: WPlan?
    var live: WLive?
    var ended: WEnded?
    var day: WDay?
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

    /// 1500 as "1,500".
    static func whole(_ v: Int) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: "en_IE")
        return f.string(from: NSNumber(value: v)) ?? String(v)
    }

    /// Milliseconds as "3 h 05 min".
    static func hours(_ ms: Double) -> String {
        let m = max(0, Int(ms / 60000))
        return "\(m / 60) h " + String(format: "%02d", m % 60) + " min"
    }

    /// Today as the phone writes a day: 2026-12-07, by the watch's own clock.
    static func dayKey(_ date: Date = Date()) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// The count's unit in words: reps, seconds or minutes.
    static func unit(_ u: String) -> String {
        u == "s" ? "seconds" : u == "min" ? "minutes" : "reps"
    }
}
