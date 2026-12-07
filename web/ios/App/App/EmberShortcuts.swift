import AppIntents

/// What Siri, Spotlight and the Action button can ask of Ember with nothing to set up: these are listed by
/// name under Settings, Action Button, Shortcut, and in the Shortcuts app under Ember. Every phrase has to
/// name the app. The actions themselves are in Shared/EmberIntents.swift.
@available(iOS 16.4, *)
struct EmberShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: OpenTalkIntent(),
            phrases: [
                "Talk to \(.applicationName)",
                "Log food with \(.applicationName)",
                "Log a meal in \(.applicationName)",
            ],
            shortTitle: "Talk to Ember",
            systemImageName: "mic.fill")
        AppShortcut(
            intent: TellEmberIntent(),
            phrases: [
                "Tell \(.applicationName) what I had",
                "Tell \(.applicationName) what I ate",
                "Make a note in \(.applicationName)",
            ],
            shortTitle: "Tell Ember what I had",
            systemImageName: "text.bubble")
        AppShortcut(
            intent: OpenScanIntent(),
            phrases: ["Scan a barcode with \(.applicationName)", "Scan food with \(.applicationName)"],
            shortTitle: "Scan a barcode",
            systemImageName: "barcode.viewfinder")
        AppShortcut(
            intent: OpenPhotoIntent(),
            phrases: ["Photograph a meal with \(.applicationName)", "Meal photo in \(.applicationName)"],
            shortTitle: "Meal photo",
            systemImageName: "camera")
        AppShortcut(
            intent: AddWaterIntent(),
            phrases: ["Add water in \(.applicationName)", "Log water in \(.applicationName)"],
            shortTitle: "Add water",
            systemImageName: "drop.fill")
        AppShortcut(
            intent: LogWeightIntent(),
            phrases: ["Log my weight in \(.applicationName)", "Weigh in with \(.applicationName)"],
            shortTitle: "Log my weight",
            systemImageName: "scalemass")
        AppShortcut(
            intent: ToggleFastIntent(),
            phrases: ["Start a fast in \(.applicationName)", "End my fast in \(.applicationName)"],
            shortTitle: "Start or end a fast",
            systemImageName: "timer")
    }
}
