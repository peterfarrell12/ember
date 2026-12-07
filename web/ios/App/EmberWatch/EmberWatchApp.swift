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
/// For pictures in the simulator only, where there is no iPhone to hand over a session: launched with
/// EMBER_WATCH_SAMPLE set, the app takes a made-up session, named Sample. 1 shows it waiting, 2 starts
/// it, 3 also ticks the first set so the rest shows. It is not in a release build or on a real watch.
enum EmberWatchSample {
    static func load() {
        guard let mode = ProcessInfo.processInfo.environment["EMBER_WATCH_SAMPLE"], let step = Int(mode), step > 0 else { return }
        func item(_ ex: String, _ n: String, _ reps: String, _ rest: Int, _ w: Double, _ r: Double, _ tip: String) -> WItem {
            WItem(ex: ex, n: n, reps: reps, rest: rest, ss: 0, tip: tip, hi: 0, u: "kg", wt: true,
                  sets: (0..<3).map { _ in WSet(w: w, r: r, done: false) })
        }
        let plan = WPlan(name: "Sample: Upper body", progId: "sample", pd: 0, items: [
            item("sample1", "Bench press", "8-10", 90, 60, 8, "Last time 60 kg x 8"),
            item("sample2", "Seated row", "10-12", 75, 45, 10, ""),
            item("sample3", "Shoulder press", "8-10", 75, 20, 8, ""),
        ])
        let payload = WPayload(v: EmberWatch.version, at: Date().timeIntervalSince1970 * 1000, on: true, plan: plan, live: nil, ended: nil)
        Task { @MainActor in
            let store = WatchStore.shared
            store.take(payload)
            if step >= 2 { store.start() }
            if step >= 3 { store.tick(0, 0, w: 60, r: 8) }
        }
    }
}
#endif
