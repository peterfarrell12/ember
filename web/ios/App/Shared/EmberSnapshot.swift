import Foundation

// What the widgets draw from, and what they hand back.
//
// The web app inside the shell writes a small summary as JSON (web/src/app/widgets.js, widgetSnapshot) into
// the app group's defaults; the widgets read it here. A tap on a widget that changes something (a habit
// ticked, water added, a fast started) changes the summary at once, so the widget shows it straight away,
// and is also added to a queue the app collects the next time it opens. The shapes below must match
// widgets.js: when one changes, WIDGET_V there and EmberStore.version here go up together.
//
// This file is compiled into both the app and the widget extension.

struct Snapshot: Codable {
    var v: Int
    var at: Double
    var who: String
    var name: String
    var days: [Day]?
    var fast: Fast?
    var weight: Weight?
    var coach: Coach?
    var meal: Meal?
    var rec: Rec?
    var journey: Journey?
    var desk: Desk?
    /// The foods the person usually has at each meal, for the Usuals widget. Their own foods only.
    var usual: [Usual]? = nil
    /// When the coach's counts were last brought up to date from the server, if later than `at`.
    var fresh: Double? = nil

    struct Day: Codable {
        var d: String
        var eaten: Int
        var target: Int
        var p: Int
        var pT: Int
        var c: Int
        var cT: Int
        var f: Int
        var fT: Int
        var water: Int
        var waterT: Int
        var logged: Bool
        var streak: Int
        var streakDone: Bool
        var freezes: Int
        var brk: Bool
        var todo: [Todo]
        var todoAll: Int
        var todoDone: Int
        var session: Session?
        var week: [Int]
        var weekDone: Int
        var weekPlan: Int
    }
    struct Usual: Codable {
        var id: String
        var m: String  // "b", "l", "d" or "s"
        var n: String
        var s: String  // the amount, in words
        var kcal: Int
        var p: Int
        var c: Int
        var f: Int
        var est: Bool?  // a figure Ember AI estimated or recalled
    }
    struct Todo: Codable, Identifiable {
        var id: String
        var t: String
        var s: String
        var done: Bool
        var k: String  // "tick", "amt" or "open"
        var v: Double?
        var of: Double?
        var step: Double?
        var u: String?
    }
    struct Session: Codable {
        var name: String
        var time: String
        var min: Int
        var n: Int
        var done: Bool
    }
    struct Fast: Codable {
        var on: Bool
        var start: Double  // milliseconds; 0 when no fast is running
        var goal: Int  // hours
    }
    struct Weight: Codable {
        var kg: Double
        var d: String
        var pace: Double?
        var pts: [Double]
    }
    struct Coach: Codable {
        var name: String
        var unread: Int
        var ckDue: String
        var call: Double
        var pkg: Pkg?
        struct Pkg: Codable {
            var title: String
            var day: Int
            var len: Int
            var step: String
        }
    }
    struct Meal: Codable {
        var plan: String
        var name: String
        var slot: String
        var kcal: Int
        var p: Int
        var left: Int
        var est: Bool
    }
    struct Rec: Codable {
        var d: String
        var score: Int  // -1 where the device gave none
        var sleep: Double
        var need: Double
        var perf: Int
        var hrv: Int
        var rhr: Int
        var strain: Double
        var steps: Int
        var stepGoal: Int
        var src: String  // "whoop", "health" or ""
        var scores: [Int]
        var sleeps: [Double]
    }
    struct Journey: Codable {
        var name: String
        var km: Int
        var finish: Int
        var next: String
        var nextKm: Int
        var way: String
        var streak: Int
        var day: Int
        var len: Int
        var state: String  // "soon", "on" or "over"
    }
    struct Desk: Codable {
        var todo: Int
        var ck: Int
        var msg: Int
        var late: Int
        var other: Int
        var rows: [Row]
        var calls: [Call]
        var week: Week
        var unread: Int
        var from: [String]
        var hab: Hab?
        var clients: [Client]
        struct Row: Codable {
            var n: String
            var what: String
            var sample: Bool
        }
        struct Call: Codable {
            var at: Double
            var n: String
            var label: String
        }
        struct Week: Codable {
            var `in`: Int
            var of: Int
            var review: Int
            var late: Int
            var due: Int
        }
        struct Hab: Codable {
            var set: Int
            var run: Int
            var slip: Int
            var built: Int
        }
        struct Client: Codable {
            var id: String
            var n: String
            var sample: Bool
            var ck: String
            var tone: String
            var sess: Int  // -1 where the client does not share that area
            var plan: Int
            var logged: Int
        }
    }
}

/// Something tapped on a widget, waiting for the app to collect it.
struct WidgetAction: Codable {
    var k: String  // "water", "tick", "amt", "fastStart", "fastEnd", "food", "weight", "say"
    var id: String?
    var n: Int?
    var by: Double?
    var m: String? = nil  // the meal a usual food goes to
    var kg: Double? = nil  // a weigh-in
    var t: String? = nil  // words said to Siri, for Ember to work out when it next opens
    var d: String?
    var at: Double
}

enum EmberStore {
    static let group = "group.ie.ember.app"
    static let version = 2
    private static let snapKey = "snapshot"
    private static let queueKey = "queue"
    private static let linkKey = "link"
    private static let countsKey = "counts"

    static var defaults: UserDefaults? { UserDefaults(suiteName: group) }

    static func dayKey(_ date: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
    static func date(_ key: String) -> Date? {
        let p = key.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return Calendar.current.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }
    static var nowMs: Double { Date().timeIntervalSince1970 * 1000 }

    // MARK: the summary

    static func load() -> Snapshot? {
        guard let s = defaults?.string(forKey: snapKey), let data = s.data(using: .utf8) else { return nil }
        guard let snap = try? JSONDecoder().decode(Snapshot.self, from: data), snap.v == version else { return nil }
        return snap
    }
    static func save(_ snap: Snapshot) {
        guard let data = try? JSONEncoder().encode(snap), let s = String(data: data, encoding: .utf8) else { return }
        defaults?.set(s, forKey: snapKey)
    }
    /// The app's own words, stored as they came.
    static func putRaw(_ json: String) {
        defaults?.set(json, forKey: snapKey)
    }

    // MARK: a coach's counts, fresh from the server

    /// Where to ask and the key to ask with (web/src/app/widgets.js, countsConfig). The key opens four counts
    /// of the coach's own desk and nothing else; the app takes it away at sign-out.
    struct CountsConfig: Codable {
        var url: String
        var apikey: String
        var key: String
    }
    /// The server's whole reply: numbers and a time. No name, no message, nothing of a client's.
    struct Counts: Codable {
        var at: Double
        var ck: Int
        var msg: Int
        var unread: Int
        var calls: Int
    }
    static func setCounts(_ json: String) {
        if json.isEmpty { defaults?.removeObject(forKey: countsKey) } else { defaults?.set(json, forKey: countsKey) }
    }
    static func countsConfig() -> CountsConfig? {
        guard let s = defaults?.string(forKey: countsKey), let data = s.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(CountsConfig.self, from: data)
    }
    /// Ask the server for the counts. nil when there is no key, no connection, or the key is no longer known.
    static func fetchCounts() async -> Counts? {
        guard let cfg = countsConfig(), let url = URL(string: cfg.url), url.scheme == "https" else { return nil }
        var req = URLRequest(url: url, timeoutInterval: 8)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(cfg.apikey, forHTTPHeaderField: "apikey")
        req.httpBody = try? JSONEncoder().encode(["p_key": cfg.key])
        guard let (data, resp) = try? await URLSession.shared.data(for: req),
            (resp as? HTTPURLResponse)?.statusCode == 200
        else { return nil }
        return try? JSONDecoder().decode(Counts.self, from: data)
    }
    /// Put fresh counts into the summary. The names beside them are the app's, as of when it was last open.
    /// A reply older than the summary is left out: the app knows more.
    @discardableResult static func applyCounts(_ c: Counts) -> Snapshot? {
        guard var snap = load(), snap.who == "coach", var k = snap.desk, c.at > snap.at else { return nil }
        k.ck = max(0, c.ck)
        k.msg = max(0, c.msg)
        k.unread = max(0, c.unread)
        if k.unread == 0 { k.from = [] }
        k.todo = k.ck + k.msg + k.late + k.other
        snap.desk = k
        snap.fresh = c.at
        save(snap)
        return snap
    }

    // MARK: what was tapped on a widget

    static func queue() -> [WidgetAction] {
        guard let s = defaults?.string(forKey: queueKey), let data = s.data(using: .utf8) else { return [] }
        return (try? JSONDecoder().decode([WidgetAction].self, from: data)) ?? []
    }
    private static func setQueue(_ q: [WidgetAction]) {
        guard let data = try? JSONEncoder().encode(Array(q.suffix(200))), let s = String(data: data, encoding: .utf8)
        else { return }
        defaults?.set(s, forKey: queueKey)
    }
    /// Hand the queue to the app and forget it.
    static func drain() -> String {
        let s = defaults?.string(forKey: queueKey) ?? "[]"
        defaults?.removeObject(forKey: queueKey)
        return s
    }
    /// A place a control asked the app to open (ie.ember.app://w/scan), taken once.
    static func takeLink() -> String {
        let s = defaults?.string(forKey: linkKey) ?? ""
        defaults?.removeObject(forKey: linkKey)
        return s
    }
    static func setLink(_ name: String) {
        defaults?.set("ie.ember.app://w/" + name, forKey: linkKey)
    }

    /// Change today's line of the summary. Returns false when there is no line for today (the app has not
    /// been opened for days): then nothing is changed and the widget asks for Ember to be opened.
    private static func today(_ change: (inout Snapshot.Day, String) -> WidgetAction?) -> Bool {
        guard var snap = load(), var days = snap.days else { return false }
        let key = dayKey(Date())
        guard let i = days.firstIndex(where: { $0.d == key }) else { return false }
        var q = queue()
        if let a = change(&days[i], key) { q.append(a) }
        snap.days = days
        save(snap)
        setQueue(q)
        return true
    }

    /// Tick a habit, or take back a tick made on the widget. A tick made in the app is left alone here.
    @discardableResult static func tick(_ id: String) -> Bool {
        guard var snap = load(), var days = snap.days else { return false }
        let key = dayKey(Date())
        guard let i = days.firstIndex(where: { $0.d == key }),
            let j = days[i].todo.firstIndex(where: { $0.id == id && $0.k == "tick" })
        else { return false }
        var q = queue()
        if days[i].todo[j].done {
            guard let at = q.lastIndex(where: { $0.k == "tick" && $0.id == id && $0.d == key }) else { return false }
            q.remove(at: at)
            days[i].todo[j].done = false
            days[i].todoDone = max(0, days[i].todoDone - 1)
        } else {
            days[i].todo[j].done = true
            days[i].todoDone = min(days[i].todoAll, days[i].todoDone + 1)
            q.append(WidgetAction(k: "tick", id: id, d: key, at: nowMs))
        }
        snap.days = days
        save(snap)
        setQueue(q)
        return true
    }

    /// Add one step to a habit that is an amount to reach.
    @discardableResult static func addAmount(_ id: String) -> Bool {
        today { day, key in
            guard let j = day.todo.firstIndex(where: { $0.id == id && $0.k == "amt" }) else { return nil }
            let step = day.todo[j].step ?? 1, of = day.todo[j].of ?? 0
            let was = day.todo[j].v ?? 0
            guard was < of else { return nil }
            day.todo[j].v = was + step
            if was + step >= of, !day.todo[j].done {
                day.todo[j].done = true
                day.todoDone = min(day.todoAll, day.todoDone + 1)
            }
            return WidgetAction(k: "amt", id: id, by: step, d: key, at: nowMs)
        }
    }

    @discardableResult static func addWater(_ ml: Int) -> Bool {
        today { day, key in
            day.water += ml
            return WidgetAction(k: "water", n: ml, d: key, at: nowMs)
        }
    }

    /// Take back the last glass added on a widget today. Water added in the app is left alone here.
    @discardableResult static func undoWater() -> Bool {
        guard var snap = load(), var days = snap.days else { return false }
        let key = dayKey(Date())
        var q = queue()
        guard let i = days.firstIndex(where: { $0.d == key }),
            let at = q.lastIndex(where: { $0.k == "water" && $0.d == key })
        else { return false }
        days[i].water = max(0, days[i].water - (q[at].n ?? 0))
        q.remove(at: at)
        snap.days = days
        save(snap)
        setQueue(q)
        return true
    }
    /// How many glasses were added on a widget today and not yet collected by the app.
    static func waterTapped() -> Int {
        let key = dayKey(Date())
        return queue().filter { $0.k == "water" && $0.d == key }.count
    }

    // MARK: usual foods

    /// The meal an hour belongs to, as the app's own Add sheet decides it (mealNow in util.js).
    static func mealNow(_ date: Date) -> String {
        let h = Calendar.current.component(.hour, from: date)
        return h < 11 ? "b" : h < 15 ? "l" : h < 17 ? "s" : h < 22 ? "d" : "s"
    }
    static func mealName(_ m: String) -> String {
        m == "b" ? "Breakfast" : m == "l" ? "Lunch" : m == "d" ? "Dinner" : "Snacks"
    }
    /// The usual foods to offer at a moment: that meal's, or failing that whatever the person has most often.
    static func usuals(_ snap: Snapshot, at date: Date, limit: Int) -> [Snapshot.Usual] {
        let all = snap.usual ?? [], m = mealNow(date)
        var out = all.filter { $0.m == m }
        if out.isEmpty {
            for u in all where !out.contains(where: { $0.id == u.id }) { out.append(u) }
        }
        return Array(out.prefix(limit))
    }

    /// Log a usual food to today: the ring moves at once, and the app writes the diary when it next opens.
    @discardableResult static func logUsual(_ id: String, meal: String) -> Bool {
        guard var snap = load(), var days = snap.days, let u = (snap.usual ?? []).first(where: { $0.id == id })
        else { return false }
        let key = dayKey(Date())
        guard let i = days.firstIndex(where: { $0.d == key }) else { return false }
        var q = queue()
        days[i].eaten += u.kcal
        days[i].p += u.p
        days[i].c += u.c
        days[i].f += u.f
        // the first food of the day keeps the streak, as it does in the app
        var first = 0
        if !days[i].streakDone {
            days[i].streakDone = true
            days[i].streak += 1
            first = 1
        }
        days[i].logged = true
        q.append(WidgetAction(k: "food", id: id, n: first, m: meal, d: key, at: nowMs))
        snap.days = days
        save(snap)
        setQueue(q)
        return true
    }
    /// Take back the last usual food logged on a widget today.
    @discardableResult static func undoUsual() -> Bool {
        guard var snap = load(), var days = snap.days else { return false }
        let key = dayKey(Date())
        var q = queue()
        guard let i = days.firstIndex(where: { $0.d == key }),
            let at = q.lastIndex(where: { $0.k == "food" && $0.d == key })
        else { return false }
        if let u = (snap.usual ?? []).first(where: { $0.id == q[at].id }) {
            days[i].eaten = max(0, days[i].eaten - u.kcal)
            days[i].p = max(0, days[i].p - u.p)
            days[i].c = max(0, days[i].c - u.c)
            days[i].f = max(0, days[i].f - u.f)
        }
        if q[at].n == 1 {
            days[i].streakDone = false
            days[i].streak = max(0, days[i].streak - 1)
            days[i].logged = false
        }
        q.remove(at: at)
        snap.days = days
        save(snap)
        setQueue(q)
        return true
    }
    /// How many times each usual food was logged on a widget today and not yet collected by the app.
    static func usualTapped() -> [String: Int] {
        let key = dayKey(Date())
        var out: [String: Int] = [:]
        for a in queue() where a.k == "food" && a.d == key { out[a.id ?? "", default: 0] += 1 }
        return out
    }

    // MARK: said to Siri

    /// Keep what the person said they had. Ember works it out the next time it opens; nothing is logged here.
    @discardableResult static func say(_ words: String) -> Bool {
        guard let snap = load(), snap.signedIn else { return false }
        let t = String(words.trimmingCharacters(in: .whitespacesAndNewlines).prefix(300))
        guard !t.isEmpty else { return false }
        var q = queue()
        q.append(WidgetAction(k: "say", t: t, d: dayKey(Date()), at: nowMs))
        setQueue(q)
        return true
    }
    /// Notes waiting for the app, not counting any too old to be logged (a day and a half).
    static func saidWaiting() -> Int {
        let oldest = nowMs - 36 * 3600_000
        return queue().filter { $0.k == "say" && $0.at >= oldest }.count
    }

    /// A weigh-in said to Siri: the Weight widget shows it at once, the app saves it when it next opens.
    @discardableResult static func weigh(_ kg: Double) -> Bool {
        guard var snap = load(), snap.signedIn, kg >= 25, kg <= 400 else { return false }
        let key = dayKey(Date()), v = (kg * 10).rounded() / 10
        var q = queue().filter { !($0.k == "weight" && $0.d == key) }
        q.append(WidgetAction(k: "weight", kg: v, d: key, at: nowMs))
        if var w = snap.weight {
            if w.d != key { w.pts.append(v) } else if !w.pts.isEmpty { w.pts[w.pts.count - 1] = v }
            w.kg = v
            w.d = key
            snap.weight = w
        } else {
            snap.weight = Snapshot.Weight(kg: v, d: key, pace: nil, pts: [v])
        }
        save(snap)
        setQueue(q)
        return true
    }

    /// Start a fast, or end the one running.
    @discardableResult static func toggleFast() -> Bool {
        guard var snap = load(), var f = snap.fast, f.on else { return false }
        var q = queue()
        if f.start > 0 {
            f.start = 0
            q.append(WidgetAction(k: "fastEnd", at: nowMs))
        } else {
            f.start = nowMs
            q.append(WidgetAction(k: "fastStart", at: nowMs))
        }
        snap.fast = f
        save(snap)
        setQueue(q)
        return true
    }
}

extension Snapshot {
    /// The day's line for a moment in time, or nil when the summary does not reach that far.
    func day(at date: Date) -> Day? {
        let key = EmberStore.dayKey(date)
        return days?.first(where: { $0.d == key })
    }
    var signedIn: Bool { who == "client" || who == "coach" }
}
