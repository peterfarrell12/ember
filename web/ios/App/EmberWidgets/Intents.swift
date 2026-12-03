import AppIntents
import WidgetKit

// What a tap on a widget can do without opening Ember. Each changes the summary on the phone at once and
// leaves a note for the app to collect (EmberStore); the diary itself is written when Ember next opens.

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

struct AddWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "Add 250 ml of water"
    static var description = IntentDescription("Adds a glass of water to today in Ember.")

    func perform() async throws -> some IntentResult {
        EmberStore.addWater(250)
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

struct ToggleFastIntent: AppIntent {
    static var title: LocalizedStringResource = "Start or end a fast"
    static var description = IntentDescription("Starts a fast in Ember, or ends the one running.")

    func perform() async throws -> some IntentResult {
        EmberStore.toggleFast()
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
