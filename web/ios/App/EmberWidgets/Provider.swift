import SwiftUI
import WidgetKit

struct EmberEntry: TimelineEntry {
    let date: Date
    let snap: Snapshot?
}

/// One timeline for every widget: now, early evening (when the streak's words change), and each midnight the
/// summary reaches, so the day's ring empties itself without the app being opened.
struct SnapProvider: TimelineProvider {
    func placeholder(in context: Context) -> EmberEntry { EmberEntry(date: Date(), snap: .example) }

    func getSnapshot(in context: Context, completion: @escaping (EmberEntry) -> Void) {
        completion(EmberEntry(date: Date(), snap: context.isPreview ? .example : EmberStore.load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<EmberEntry>) -> Void) {
        let snap = EmberStore.load()
        // a coach's counts are asked of the server, so a check-in that arrives while Ember is closed shows;
        // iOS decides how often a widget may really ask (a few times an hour at most)
        guard snap?.who == "coach", EmberStore.countsConfig() != nil else {
            return completion(Timeline(entries: emberEntries(snap), policy: .atEnd))
        }
        Task {
            var now = snap
            if let c = await EmberStore.fetchCounts(), let fresh = EmberStore.applyCounts(c) { now = fresh }
            completion(Timeline(entries: emberEntries(now), policy: .after(Date().addingTimeInterval(15 * 60))))
        }
    }
}

func emberEntries(_ snap: Snapshot?) -> [EmberEntry] {
    let now = Date(), cal = Calendar.current
    var dates = [now]
    if let evening = cal.date(bySettingHour: 18, minute: 0, second: 0, of: now), evening > now { dates.append(evening) }
    // a fast reaching its goal changes the words
    if let f = snap?.fast, f.start > 0 {
        let goal = Date(timeIntervalSince1970: f.start / 1000 + Double(f.goal) * 3600)
        if goal > now { dates.append(goal) }
    }
    // a call that has started drops off the coach's day
    for c in snap?.desk?.calls ?? [] {
        let end = Date(timeIntervalSince1970: c.at / 1000 + 1800)
        if end > now { dates.append(end) }
    }
    // the Usuals widget offers the foods of the meal it is: the hours a meal begins (mealNow)
    for h in [11, 15, 17, 22] {
        if let t = cal.date(bySettingHour: h, minute: 0, second: 0, of: now), t > now { dates.append(t) }
    }
    let start = cal.startOfDay(for: now)
    for i in 1...4 {
        if let midnight = cal.date(byAdding: .day, value: i, to: start) { dates.append(midnight) }
    }
    return dates.sorted().map { EmberEntry(date: $0, snap: snap) }
}

extension Snapshot {
    /// What the widget gallery shows before the widget is added. Invented figures, never the person's.
    static var example: Snapshot {
        let key = EmberStore.dayKey(Date())
        let todo = [
            Todo(id: "a", t: "10 minute walk after lunch", s: "", done: true, k: "tick"),
            Todo(id: "b", t: "Creatine", s: "", done: true, k: "tick"),
            Todo(id: "c", t: "Protein at breakfast", s: "", done: false, k: "tick"),
            Todo(id: "d", t: "Lower body A", s: "", done: false, k: "open"),
            Todo(id: "e", t: "Weekly check-in", s: "", done: false, k: "open"),
        ]
        let day = Day(
            d: key, eaten: 1560, target: 2200, p: 108, pT: 150, c: 132, cT: 220, f: 36, fT: 65, water: 1250,
            waterT: 2500, logged: true, streak: 23, streakDone: true, freezes: 1, brk: false, todo: todo, todoAll: 5,
            todoDone: 2, session: Session(name: "Lower body A", time: "18:00", min: 55, n: 6, done: false),
            week: [2, 0, 2, 1, 0, 0, 0], weekDone: 2, weekPlan: 3)
        let now = EmberStore.nowMs
        let desk = Desk(
            todo: 6, ck: 3, msg: 2, late: 1, other: 0,
            rows: [
                .init(n: "Niamh B.", what: "Weekly check-in", sample: true),
                .init(n: "Conor R.", what: "2 unread messages", sample: true),
                .init(n: "Emma T.", what: "Check-in not in", sample: true),
            ],
            calls: [.init(at: now + 3600_000, n: "Aoife M.", label: "Call")],
            week: .init(in: 9, of: 14, review: 3, late: 1, due: 4), unread: 2, from: ["Conor R."],
            hab: .init(set: 20, run: 9, slip: 2, built: 1),
            clients: [.init(id: "x", n: "Aoife M.", sample: true, ck: "Answered", tone: "good", sess: 3, plan: -1, logged: 6)])
        return Snapshot(
            v: EmberStore.version, at: now, who: "coach", name: "", days: [day],
            fast: Fast(on: true, start: now - 11.7 * 3600_000, goal: 16),
            weight: Weight(kg: 82.4, d: key, pace: -0.3, pts: [84, 83.8, 83.5, 83.4, 83.1, 82.9, 82.8, 82.6, 82.4]),
            coach: Coach(
                name: "Your coach", unread: 2, ckDue: key, call: now + 26 * 3600_000,
                pkg: .init(title: "Ignite phase", day: 9, len: 28, step: "Lesson 3")),
            meal: Meal(plan: "Lean week", name: "Chicken, rice and greens", slot: "Lunch", kcal: 610, p: 48, left: 2, est: false),
            rec: Rec(
                d: key, score: 74, sleep: 7.3, need: 8, perf: 88, hrv: 62, rhr: 51, strain: 11.2, steps: 6400,
                stepGoal: 8000, src: "", scores: [61, 70, 55, 82, 74, 66, 74], sleeps: [6.8, 7.4, 6.1, 8, 7.2, 7, 7.3]),
            journey: Journey(
                name: "January journey", km: 184, finish: 420, next: "Croagh Patrick", nextKm: 26, way: "By bicycle",
                streak: 5, day: 12, len: 28, state: "on"),
            desk: desk,
            usual: [
                Usual(id: "ua", m: "b", n: "Porridge with milk", s: "1 bowl", kcal: 310, p: 12, c: 48, f: 7, est: false),
                Usual(id: "ub", m: "b", n: "Americano", s: "1 mug", kcal: 5, p: 0, c: 1, f: 0, est: false),
                Usual(id: "uc", m: "b", n: "Banana", s: "1 medium", kcal: 95, p: 1, c: 23, f: 0, est: false),
                Usual(id: "ud", m: "b", n: "Greek yoghurt", s: "150 g", kcal: 140, p: 14, c: 6, f: 7, est: false),
            ])
    }
}
