import AppIntents
import Foundation

/// The Action button on Apple Watch Ultra (round 3 of the Apple Watch plan). Chosen under Settings, Action
/// Button, Workout, Ember: the first press starts today's session, exactly as a tap on Start does, and each
/// press after that, while the session runs, ticks the set in hand (or ends a rest that is counting down).
/// These must live in the watch app itself, not in an extension.
enum EmberWorkoutKind: String, AppEnum {
    case session

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Session"
    static var caseDisplayRepresentations: [EmberWorkoutKind: DisplayRepresentation] = [
        .session: DisplayRepresentation(title: "Today's session", subtitle: "Your programme's next day")
    ]
}

struct EmberStartSessionIntent: StartWorkoutIntent {
    static var title: LocalizedStringResource = "Start today's session"
    static var suggestedWorkouts: [EmberStartSessionIntent] = [EmberStartSessionIntent()]

    @Parameter(title: "Session")
    var workoutStyle: EmberWorkoutKind

    init() {
        workoutStyle = .session
    }

    var displayRepresentation: DisplayRepresentation {
        EmberWorkoutKind.caseDisplayRepresentations[workoutStyle] ?? DisplayRepresentation(title: "Today's session")
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        let store = WatchStore.shared
        // with nothing planned nothing is started: the app is open on its first screen, which says so
        if store.session == nil { store.start() }
        if let s = store.session {
            // the workout is begun here too, so that it is running by the time this returns
            await WorkoutRunner.shared.begin(kind: s.kind)
        }
        return .result()
    }
}

/// The next press, while a session runs.
struct EmberTickSetIntent: AppIntent {
    static var title: LocalizedStringResource = "Tick the set"

    @MainActor
    func perform() async throws -> some IntentResult {
        WatchStore.shared.press()
        return .result()
    }
}
