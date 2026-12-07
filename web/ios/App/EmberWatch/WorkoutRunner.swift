import AppIntents
import Foundation
import HealthKit

/// The Apple Health workout that runs while a session is trained with the watch. It is what keeps Ember
/// awake when the wrist drops, reads the heart rate, and saves the session to Apple Health as a workout.
/// Without the person's permission none of that happens and the session still works: the rest's tap then
/// comes only while the screen is on.
@MainActor
final class WorkoutRunner: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    static let shared = WorkoutRunner()

    /// The heart rate now, 0 when it is not known.
    @Published var bpm = 0

    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var starting = false

    private static let heart = HKQuantityType.quantityType(forIdentifier: .heartRate)
    private static let perMinute = HKUnit.count().unitDivided(by: .minute())

    func begin(kind: String) async {
        guard HKHealthStore.isHealthDataAvailable(), session == nil, !starting else { return }
        starting = true
        defer { starting = false }
        var read: Set<HKObjectType> = []
        if let heart = Self.heart { read.insert(heart) }
        do {
            try await store.requestAuthorization(toShare: [HKObjectType.workoutType()], read: read)
        } catch {
            return
        }
        guard store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else { return }
        let config = HKWorkoutConfiguration()
        config.activityType = kind == "rehab" ? .flexibility : .traditionalStrengthTraining
        config.locationType = .indoor
        do {
            let s = try HKWorkoutSession(healthStore: store, configuration: config)
            let b = s.associatedWorkoutBuilder()
            b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
            s.delegate = self
            b.delegate = self
            session = s
            builder = b
            let from = Date()
            s.startActivity(with: from)
            try await b.beginCollection(at: from)
            // on a watch with an Action button, the next press ticks the set in hand, however the session began
            _ = try? await EmberStartSessionIntent().donate(result: .result(actionButtonIntent: EmberTickSetIntent()))
        } catch {
            session?.end()
            session = nil
            builder = nil
        }
    }

    /// End the workout. Saved, it goes to Apple Health marked as Ember's; otherwise nothing is kept.
    /// Gives the session's average and highest heart rate, 0 where there was none.
    func end(save: Bool) async -> (hr: Int, hx: Int, saved: Bool) {
        guard let s = session, let b = builder else { return (0, 0, false) }
        session = nil
        builder = nil
        bpm = 0
        var hr = 0
        var hx = 0
        if let heart = Self.heart, let stats = b.statistics(for: heart) {
            hr = Int((stats.averageQuantity()?.doubleValue(for: Self.perMinute) ?? 0).rounded())
            hx = Int((stats.maximumQuantity()?.doubleValue(for: Self.perMinute) ?? 0).rounded())
        }
        s.end()
        var saved = false
        do {
            try await b.endCollection(at: Date())
            if save {
                try await b.addMetadata([HKMetadataKeyWorkoutBrandName: "Ember"])
                saved = (try await b.finishWorkout()) != nil
            } else {
                b.discardWorkout()
            }
        } catch {
            saved = false
        }
        return (hr, hx, saved)
    }

    nonisolated func workoutSession(
        _ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
        from fromState: HKWorkoutSessionState, date: Date
    ) {}

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {}

    nonisolated func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}

    nonisolated func workoutBuilder(
        _ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>
    ) {
        guard let heart = HKQuantityType.quantityType(forIdentifier: .heartRate), collectedTypes.contains(heart),
            let latest = workoutBuilder.statistics(for: heart)?.mostRecentQuantity()
        else { return }
        let value = Int(latest.doubleValue(for: HKUnit.count().unitDivided(by: .minute())).rounded())
        Task { @MainActor in self.bpm = value }
    }
}
