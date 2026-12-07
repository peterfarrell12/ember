import HealthKit
import SwiftUI
import WatchKit

/// Ember on Apple Watch: the session on the wrist. It works through the iPhone app and never signs in or
/// talks to Ember's server itself (see web/src/app/watch.js for the rules).
final class EmberWatchDelegate: NSObject, WKApplicationDelegate {
    func applicationDidFinishLaunching() {
        WatchLink.shared.start()
        #if DEBUG && targetEnvironment(simulator)
        EmberWatchSample.load()
        #endif
    }

    /// The iPhone app began a session and asked the watch to follow it.
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        let kind = workoutConfiguration.activityType == .flexibility ? "rehab" : "train"
        Task { @MainActor in
            await WorkoutRunner.shared.begin(kind: kind)
            // if the session itself never arrives, the workout is not left running
            try? await Task.sleep(nanoseconds: 30_000_000_000)
            if WatchStore.shared.session == nil { _ = await WorkoutRunner.shared.end(save: false) }
        }
    }
}

@main
struct EmberWatchApp: App {
    @WKApplicationDelegateAdaptor(EmberWatchDelegate.self) private var delegate
    @StateObject private var store = WatchStore.shared
    @StateObject private var runner = WorkoutRunner.shared

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .environmentObject(runner)
        }
    }
}

#if DEBUG && targetEnvironment(simulator)
/// For pictures in the simulator only, where there is no iPhone to hand anything over: launched with
/// EMBER_WATCH_SAMPLE set, the app takes a made-up day and session, named Sample. 1 shows the session
/// waiting, 2 starts it, 3 also ticks the first set so the rest shows, 4 opens the habits, 5 the weigh-in,
/// and 6 is a day with nothing planned, a fast running and some water logged. 7 lays the complications out
/// in the app as the watch face draws them, 8 the larger ones the Smart Stack shows with a session under
/// way and resting, and 9 is 3 followed by one press of the Action button (the rest is ended). It is not
/// in a release build or on a real watch.
enum EmberWatchSample {
    static var shot = ""

    static func load() {
        guard let mode = ProcessInfo.processInfo.environment["EMBER_WATCH_SAMPLE"], let step = Int(mode), step > 0 else { return }
        shot = step == 4 ? "habits" : step == 5 ? "weigh" : step == 7 ? "face" : step == 8 ? "stack" : ""
        func item(_ ex: String, _ n: String, _ reps: String, _ rest: Int, _ w: Double, _ r: Double, _ tip: String) -> WItem {
            WItem(ex: ex, n: n, reps: reps, rest: rest, ss: 0, tip: tip, hi: 10, u: "reps", wt: true,
                  sets: (0..<3).map { _ in WSet(w: w, r: r, done: false) })
        }
        let plan = WPlan(name: "Sample: Upper body", progId: "sample", pd: 0, items: [
            item("sample1", "Bench press", "8-10", 90, 60, 8, "Last time 60 kg x 8"),
            item("sample2", "Seated row", "10-12", 75, 45, 10, ""),
            item("sample3", "Shoulder press", "8-10", 75, 20, 8, ""),
        ])
        let now = Date().timeIntervalSince1970 * 1000
        let day = WDay(
            d: WFormat.dayKey(), eaten: 1160, target: 2400, streak: 12, kept: true, water: step == 6 || step >= 7 ? 750 : 500, waterT: 2000, step: 250,
            habits: [
                WHabit(id: "s1", t: "Sample: 10 minute walk after lunch", k: "tick", done: true, v: 0, of: 0, step: 0, u: ""),
                WHabit(id: "s2", t: "Sample: Protein with breakfast", k: "tick", done: false, v: 0, of: 0, step: 0, u: ""),
                WHabit(id: "s3", t: "Sample: Portions of veg", k: "amt", done: false, v: 2, of: 5, step: 1, u: ""),
            ],
            fast: WFast(on: step == 6 || step == 7 || step == 8, start: step == 6 || step == 7 || step == 8 ? now - 3.2 * 3_600_000 : 0, goal: 16),
            kg: 82.4, ack: 0, ackAt: 0)
        let payload = WPayload(v: EmberWatch.version, at: now, on: true, plan: step == 6 ? nil : plan, live: nil, ended: nil, day: day)
        // after the first screen is drawn: a change published while it is being drawn is a SwiftUI fault
        Task { @MainActor in
            let store = WatchStore.shared
            store.take(payload)
            if step == 2 || step == 3 || step == 8 || step == 9 { store.start() }
            if step == 3 || step == 8 || step == 9 { store.tick(0, 0, w: 60, r: 8) }
            if step == 9 { store.press() }
        }
    }
}
#endif
