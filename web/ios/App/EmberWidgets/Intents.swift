import AppIntents
import WidgetKit

// What a tap on a widget can do without opening Ember, for the buttons only a widget has. Each changes the
// summary on the phone at once and leaves a note for the app to collect (EmberStore); the diary itself is
// written when Ember next opens. The actions Siri and the Action button share are in Shared/EmberIntents.swift.

struct TickHabitIntent: AppIntent {
    static var title: LocalizedStringResource = "Tick a habit"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Habit") var id: String
    init() {}
    init(id: String) { self.id = id }

    func perform() async throws -> some IntentResult {
        EmberStore.tick(id)
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

struct AddAmountIntent: AppIntent {
    static var title: LocalizedStringResource = "Add to a habit"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Habit") var id: String
    init() {}
    init(id: String) { self.id = id }

    func perform() async throws -> some IntentResult {
        EmberStore.addAmount(id)
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

struct UndoWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "Take back a glass of water"
    static var isDiscoverable: Bool = false

    func perform() async throws -> some IntentResult {
        EmberStore.undoWater()
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

/// One of the person's usual foods, logged at the amount they last had it.
struct LogUsualIntent: AppIntent {
    static var title: LocalizedStringResource = "Log a usual food"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Food") var id: String
    @Parameter(title: "Meal") var meal: String
    init() {}
    init(id: String, meal: String) {
        self.id = id
        self.meal = meal
    }

    func perform() async throws -> some IntentResult {
        EmberStore.logUsual(id, meal: meal)
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

struct UndoUsualIntent: AppIntent {
    static var title: LocalizedStringResource = "Take back the last food"
    static var isDiscoverable: Bool = false

    func perform() async throws -> some IntentResult {
        EmberStore.undoUsual()
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
