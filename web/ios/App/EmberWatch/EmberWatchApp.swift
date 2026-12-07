import HealthKit
import SwiftUI
import WatchKit

/// Ember on Apple Watch: the session on the wrist. It works through the iPhone app and never signs in or
/// talks to Ember's server itself (see web/src/app/watch.js for the rules).
final class EmberWatchDelegate: NSObject, WKApplicationDelegate {
    func applicationDidFinishLaunching() {
        WatchLink.shared.start()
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
