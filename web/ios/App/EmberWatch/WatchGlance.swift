import Foundation

/// The few things the watch face shows, as the watch app last knew them. The app writes this into the app
/// group whenever anything changes (WatchStore.save) and the complications read it: they never talk to the
/// iPhone themselves. It holds what the plan's round 3 names and nothing more: calories against the day's
/// budget, the streak, water, the fast, and the session (the one to start, or the one under way). No food
/// by name, no weight, no habit's name, nothing of anyone else's. Signed out, it is empty.
///
/// This file is compiled into the watch app and into its widget extension, so it stands on its own.
struct WGlance: Codable, Equatable {
    var on = false
    /// The day the figures are of, as the phone writes a day: 2026-12-07.
    var d = ""
    var eaten = 0
    var target = 0
    var streak = 0
    /// Today is already logged, so the streak is kept.
    var kept = false
    var water = 0
    var waterT = 0
    var fastOn = false
    var fastStart = 0.0
    var fastGoal = 16
    /// The session a tap on Start would begin: "" when nothing is planned.
    var plan = ""
    var planCount = 0
    /// A session is under way: its name, the exercise in hand, the set, and how far through it is.
    var live = false
    var name = ""
    var ex = ""
    var set = 0
    var sets = 0
    var done = 0
    var all = 0
    /// When the rest ends (milliseconds since 1970), 0 when none is counting down.
    var restEnd = 0.0

    var left: Int { max(0, target - eaten) }
    var over: Int { max(0, eaten - target) }
    var fastFrom: Date { Date(timeIntervalSince1970: fastStart / 1000) }
    var fastTo: Date { fastFrom.addingTimeInterval(Double(max(1, fastGoal)) * 3600) }
    var restDate: Date { Date(timeIntervalSince1970: restEnd / 1000) }

    /// The same picture as it stands at another moment: a new day starts with nothing eaten, nothing drunk
    /// and the streak not yet kept, and a rest that has run out is over.
    func at(_ date: Date) -> WGlance {
        var g = self
        if g.restEnd > 0, g.restDate <= date { g.restEnd = 0 }
        let key = WGlance.dayKey(date)
        if g.on, !g.d.isEmpty, g.d != key {
            g.d = key
            g.eaten = 0
            g.water = 0
            g.kept = false
        }
        return g
    }

    static func dayKey(_ date: Date = Date()) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// 1500 as "1,500".
    static func whole(_ v: Int) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: "en_IE")
        return f.string(from: NSNumber(value: v)) ?? String(v)
    }

    /// A figure short enough for a small complication: 1240 as "1240", 12400 as "12k".
    static func short(_ v: Int) -> String {
        v >= 10000 ? "\(v / 1000)k" : String(v)
    }

    /// Millilitres as litres to one place: 750 as "0.8".
    static func litres(_ ml: Int) -> String {
        String(format: "%.1f", Double(ml) / 1000)
    }
}

/// Where the glance is kept: the app group the watch app and its complications share.
enum WGlanceBox {
    static let group = "group.ie.ember.app"
    private static let key = "watchGlance"

    static func read() -> WGlance {
        guard let data = UserDefaults(suiteName: group)?.data(forKey: key),
            let g = try? JSONDecoder().decode(WGlance.self, from: data)
        else { return WGlance() }
        return g
    }

    /// Keep it. True when it is not what was there, so the complications should be drawn again.
    @discardableResult
    static func write(_ g: WGlance) -> Bool {
        guard let box = UserDefaults(suiteName: group) else { return false }
        if read() == g, box.data(forKey: key) != nil { return false }
        guard let data = try? JSONEncoder().encode(g) else { return false }
        box.set(data, forKey: key)
        return true
    }
}
