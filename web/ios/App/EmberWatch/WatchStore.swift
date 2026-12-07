import Foundation
import SwiftUI
import WatchKit

/// Everything the watch app knows, and everything a tap does.
///
/// The watch is told by the iPhone app (take), keeps the session itself so it carries on with the phone in a
/// locker, and sends back what was done (WatchLink.send). What it sends is numbered, and the phone says how
/// far it has got (`ack`), so a tick made here is never lost to an older picture from the phone.
@MainActor
final class WatchStore: ObservableObject {
    static let shared = WatchStore()

    /// Someone is signed in to Ember on the phone.
    @Published var on = false
    /// The phone's app is newer than this one understands.
    @Published var stale = false
    @Published var plan: WPlan?
    @Published var session: WSession?
    @Published var summary: WSummary?
    /// An exercise the person chose to look at in place of the one in hand.
    @Published var focus: Int?

    private var pending: [[String: Any]] = []
    private var seq = 0
    private var lastAt = 0.0
    private var closed: [Double] = []
    private var ticker: Timer?
    private var warned = false
    private let box = UserDefaults.standard

    private init() {
        on = box.bool(forKey: "on")
        seq = box.integer(forKey: "seq")
        lastAt = box.double(forKey: "at")
        closed = (box.array(forKey: "closed") as? [Double]) ?? []
        plan = read("plan")
        session = read("session")
        if let data = box.data(forKey: "pending"),
            let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
        {
            pending = list
        }
        if session != nil { run() }
    }

    // MARK: what the phone says

    func take(_ p: WPayload) {
        guard p.at >= lastAt else { return }
        lastAt = p.at
        guard p.v == EmberWatch.version else {
            stale = true
            return
        }
        stale = false
        guard p.on else { return wipe() }
        on = true
        plan = p.plan
        if let live = p.live {
            if !closed.contains(live.start) {
                if let s = session, s.start != live.start, s.led, s.setsDone > 0 {
                    // the phone has another session; the one begun here has work in it and carries on
                } else {
                    adopt(live)
                }
            }
        } else if let s = session {
            if let e = p.ended, e.start == s.start {
                close(save: e.kept)
            } else if s.known {
                close(save: true)
            }
        }
        save()
    }

    private func adopt(_ live: WLive) {
        let mine = session?.start == live.start
        if !mine { pending.removeAll() }
        var s = WSession(
            start: live.start, name: live.name, kind: live.kind, progId: live.progId, pd: live.pd,
            items: live.items, timer: live.timer, led: mine ? (session?.led ?? false) : false, known: true)
        pending.removeAll { (($0["n"] as? Int) ?? 0) <= live.ack }
        for e in pending { replay(e, into: &s) }
        let fresh = session == nil || !mine
        session = s
        if fresh {
            focus = nil
            summary = nil
            run()
            Task { await WorkoutRunner.shared.begin(kind: s.kind) }
        }
    }

    private func replay(_ e: [String: Any], into s: inout WSession) {
        guard let k = e["k"] as? String else { return }
        if k == "set", let i = e["i"] as? Int, let j = e["j"] as? Int, s.items.indices.contains(i),
            s.items[i].sets.indices.contains(j)
        {
            if let w = e["w"] as? Double, w > 0 { s.items[i].sets[j].w = w }
            if let r = e["r"] as? Double, r > 0 { s.items[i].sets[j].r = r }
            s.items[i].sets[j].done = (e["done"] as? Bool) ?? false
        } else if k == "rest" {
            let end = (e["end"] as? Double) ?? 0
            s.timer =
                end > now() ? WTimer(end: end, total: (e["total"] as? Int) ?? 0, label: "Rest") : nil
        }
    }

    // MARK: what a tap does

    /// Begin today's session on the wrist.
    func start() {
        guard session == nil, let p = plan else { return }
        let s = WSession(
            start: now().rounded(), name: p.name, kind: "train", progId: p.progId, pd: p.pd, items: p.items,
            timer: nil, led: true, known: false)
        session = s
        summary = nil
        focus = nil
        pending.removeAll()
        emit(["k": "start", "progId": p.progId, "pd": p.pd, "name": p.name], start: s.start, keep: false)
        run()
        save()
        WKInterfaceDevice.current().play(.start)
        Task { await WorkoutRunner.shared.begin(kind: s.kind) }
    }

    /// Tick a set, with the weight and the count as they stand on the screen; a ticked set is unticked.
    func tick(_ i: Int, _ j: Int, w: Double, r: Double) {
        guard var s = session, s.items.indices.contains(i), s.items[i].sets.indices.contains(j) else { return }
        let was = s.items[i].sets[j].done
        s.items[i].sets[j].w = w
        s.items[i].sets[j].r = r > 0 ? r : Double(s.items[i].hi)
        s.items[i].sets[j].done = !was
        let set = s.items[i].sets[j]
        emit(["k": "set", "i": i, "j": j, "w": set.w, "r": set.r, "done": set.done], start: s.start, keep: true)
        if !was {
            WKInterfaceDevice.current().play(.success)
            // inside a superset or a circuit there is no rest until its last exercise
            let straightOn = s.items[i].ss == 1 && i + 1 < s.items.count
            if !s.allDone, !straightOn, s.items[i].rest > 0 {
                let t = WTimer(end: now() + Double(s.items[i].rest) * 1000, total: s.items[i].rest, label: "Rest")
                s.timer = t
                warned = false
                emit(["k": "rest", "end": t.end, "total": t.total], start: s.start, keep: true)
            }
            if focus == i, s.items[i].finished { focus = nil }
        }
        session = s
        save()
    }

    /// Make the rest longer or shorter.
    func rest(by seconds: Int) {
        guard var s = session, var t = s.timer else { return }
        t.end += Double(seconds) * 1000
        t.total = max(5, t.total + seconds)
        s.timer = t.end > now() ? t : nil
        session = s
        emit(["k": "rest", "end": s.timer?.end ?? 0, "total": s.timer?.total ?? 0], start: s.start, keep: true)
        save()
    }

    func skipRest() {
        guard var s = session, s.timer != nil else { return }
        s.timer = nil
        session = s
        emit(["k": "rest", "end": 0.0, "total": 0], start: s.start, keep: true)
        save()
    }

    /// Finish the session: it goes to the phone, which writes it into Ember, and to Apple Health as a workout.
    func finish(hurt: Bool) async {
        guard let s = session, s.setsDone > 0 else { return }
        let end = now()
        session = nil
        focus = nil
        shut(s.start)
        let heart = await WorkoutRunner.shared.end(save: true)
        let items: [[String: Any]] = s.items.compactMap { (it: WItem) -> [String: Any]? in
            let sets = it.sets.filter { $0.done }.map { [$0.w, $0.r] }
            return sets.isEmpty ? nil : ["ex": it.ex, "sets": sets]
        }
        emit(
            [
                "k": "done", "end": end, "name": s.name, "kind": s.kind, "progId": s.progId, "pd": s.pd,
                "hurt": hurt, "hr": heart.hr, "hx": heart.hx, "items": items,
            ], start: s.start, keep: false)
        summary = WSummary(
            name: s.name, minutes: max(1, Int(((end - s.start) / 60000).rounded())), sets: s.setsDone,
            hr: heart.hr, hx: heart.hx, saved: heart.saved)
        save()
        WKInterfaceDevice.current().play(.success)
    }

    /// Throw the session away: nothing is written anywhere.
    func discard() async {
        guard let s = session else { return }
        session = nil
        focus = nil
        shut(s.start)
        emit(["k": "discard"], start: s.start, keep: false)
        _ = await WorkoutRunner.shared.end(save: false)
        save()
    }

    // MARK: inside

    /// The phone finished or discarded the session this watch was showing.
    private func close(save keep: Bool) {
        guard let s = session else { return }
        session = nil
        focus = nil
        shut(s.start)
        Task { _ = await WorkoutRunner.shared.end(save: keep) }
    }

    private func shut(_ start: Double) {
        pending.removeAll()
        closed = Array((closed + [start]).suffix(10))
        ticker?.invalidate()
        ticker = nil
    }

    private func wipe() {
        let had = session != nil
        on = false
        plan = nil
        session = nil
        summary = nil
        focus = nil
        pending.removeAll()
        ticker?.invalidate()
        ticker = nil
        if had { Task { _ = await WorkoutRunner.shared.end(save: false) } }
        save()
    }

    private func emit(_ fields: [String: Any], start: Double, keep: Bool) {
        seq += 1
        var e = fields
        e["n"] = seq
        e["start"] = start
        e["at"] = now()
        if keep { pending.append(e) }
        WatchLink.shared.send(e)
    }

    /// While a session runs, a rest that ends taps the wrist, with a lighter tap ten seconds before.
    private func run() {
        ticker?.invalidate()
        ticker = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.beat() }
        }
    }

    private func beat() {
        guard var s = session, let t = s.timer else { return }
        let left = (t.end - now()) / 1000
        if left <= 0 {
            s.timer = nil
            session = s
            warned = false
            WKInterfaceDevice.current().play(.notification)
            save()
        } else if left <= 10, !warned, t.total > 20 {
            warned = true
            WKInterfaceDevice.current().play(.directionUp)
        }
    }

    private func now() -> Double { Date().timeIntervalSince1970 * 1000 }

    private func read<T: Decodable>(_ key: String) -> T? {
        guard let data = box.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(T.self, from: data)
    }

    private func write<T: Encodable>(_ key: String, _ value: T?) {
        if let value, let data = try? JSONEncoder().encode(value) {
            box.set(data, forKey: key)
        } else {
            box.removeObject(forKey: key)
        }
    }

    private func save() {
        box.set(on, forKey: "on")
        box.set(seq, forKey: "seq")
        box.set(lastAt, forKey: "at")
        box.set(closed, forKey: "closed")
        write("plan", plan)
        write("session", session)
        if let data = try? JSONSerialization.data(withJSONObject: pending) {
            box.set(data, forKey: "pending")
        }
    }
}
