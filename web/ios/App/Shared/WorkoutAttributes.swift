import Foundation

#if canImport(ActivityKit)
    import ActivityKit

    /// The session under way, as the lock screen and Dynamic Island show it. Compiled into the app (which
    /// starts and updates it) and the widget extension (which draws it).
    @available(iOS 16.2, *)
    struct WorkoutAttributes: ActivityAttributes {
        struct ContentState: Codable, Hashable {
            var ex: String
            var set: Int
            var sets: Int
            var load: String
            var next: String
            var exI: Int
            var exN: Int
            var done: Bool
            var restEnd: Date?
            var restTotal: Int
            var label: String
        }
        var name: String
        var start: Date
    }
#endif

/// The session as the web app sends it (widgets.js, workoutState).
struct WorkoutMessage: Codable {
    var name: String
    var start: Double
    var ex: String
    var set: Int
    var sets: Int
    var load: String
    var next: String
    var exI: Int
    var exN: Int
    var done: Bool
    var restEnd: Double
    var restTotal: Int
    var label: String
}
