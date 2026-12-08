import AppIntents
import WidgetKit

// What Ember can be asked to do from outside it: by a widget's button, a control in Control Centre, the
// Action button, Siri, Spotlight or a shortcut of the person's own.
//
// This file is compiled into both the app and the widget extension. A control or a shortcut can only bring
// the app to the front when its action is part of the app as well, and Siri and the Action button find
// actions through the app (EmberShortcuts.swift). The app itself still installs on iOS 15, where none of
// this exists, so every type says it needs iOS 16.
//
// Two kinds of action:
//  - one that opens Ember leaves a note of where to go (EmberStore.setLink) and brings the app forward; the
//    app reads the note as it wakes (05j-widgets.js, wgDrain) and opens that screen.
//  - one that does not open Ember changes the summary on the phone at once, so the widgets show it, and
//    queues it for the app to write into the diary when it next opens (EmberStore).

// MARK: actions that open Ember

@available(iOS 16.0, *)
struct OpenTalkIntent: AppIntent {
    static var title: LocalizedStringResource = "Talk to Ember"
    static var description = IntentDescription("Opens Ember already listening, to log food by saying it.")
    static var openAppWhenRun: Bool = true
    func perform() async throws -> some IntentResult {
        EmberStore.setLink("talk")
        return .result()
    }
}

@available(iOS 16.0, *)
struct OpenScanIntent: AppIntent {
    static var title: LocalizedStringResource = "Scan a barcode"
    static var description = IntentDescription("Opens Ember's barcode scanner.")
    static var openAppWhenRun: Bool = true
    func perform() async throws -> some IntentResult {
        EmberStore.setLink("scan")
        return .result()
    }
}

@available(iOS 16.0, *)
struct OpenPhotoIntent: AppIntent {
    static var title: LocalizedStringResource = "Photograph a meal"
    static var description = IntentDescription("Opens Ember's camera to log a meal from a photo.")
    static var openAppWhenRun: Bool = true
    func perform() async throws -> some IntentResult {
        EmberStore.setLink("photo")
        return .result()
    }
}

// MARK: actions that do not open Ember

@available(iOS 16.0, *)
struct AddWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "Add water"
    static var description = IntentDescription("Adds a glass of water to today in Ember.")

    @Parameter(title: "Millilitres", default: 250, inclusiveRange: (50, 2000))
    var ml: Int

    init() {}
    init(ml: Int) { self.ml = ml }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let ok = EmberStore.addWater(ml)
        WidgetCenter.shared.reloadAllTimelines()
        let text = ok ? "Added \(ml) ml of water." : "Open Ember first to bring it up to date."
        return .result(dialog: IntentDialog(stringLiteral: text))
    }
}

@available(iOS 16.0, *)
struct ToggleFastIntent: AppIntent {
    static var title: LocalizedStringResource = "Start or end a fast"
    static var description = IntentDescription("Starts a fast in Ember, or ends the one running.")

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let was = (EmberStore.load()?.fast?.start ?? 0) > 0
        let ok = EmberStore.toggleFast()
        WidgetCenter.shared.reloadAllTimelines()
        let text =
            !ok ? "Turn the fasting timer on in Ember first." : was ? "Your fast has ended." : "Your fast has started."
        return .result(dialog: IntentDialog(stringLiteral: text))
    }
}

/// Said to Siri, with Ember shut: "Tell Ember what I had". The words are kept on the phone and nothing is
/// logged here. The next time Ember opens they are worked out by Ember AI exactly as words spoken in the app
/// are, in the person's sight, with what was heard, Fix and Undo.
@available(iOS 16.0, *)
struct TellEmberIntent: AppIntent {
    static var title: LocalizedStringResource = "Tell Ember what you had"
    static var description = IntentDescription(
        "Say what you ate or drank. Ember keeps your words on this phone and works them out the next time it opens.")

    @Parameter(title: "What you had", requestValueDialog: "What did you have?")
    var words: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let ok = EmberStore.say(words)
        WidgetCenter.shared.reloadAllTimelines()
        let text =
            ok ? "Kept. Ember will work it out and log it the next time you open it." : "Open Ember and sign in first."
        return .result(dialog: IntentDialog(stringLiteral: text))
    }
}

@available(iOS 16.0, *)
struct LogWeightIntent: AppIntent {
    static var title: LocalizedStringResource = "Log my weight"
    static var description = IntentDescription("Saves today's weigh-in in Ember, in kilograms.")

    @Parameter(
        title: "Weight in kilograms", inclusiveRange: (25, 400), requestValueDialog: "What do you weigh, in kilograms?")
    var kg: Double

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let ok = EmberStore.weigh(kg)
        WidgetCenter.shared.reloadAllTimelines()
        let shown = (kg * 10).rounded() / 10
        let text = ok ? "Weigh-in saved: \(shown.formatted()) kg." : "Open Ember and sign in first."
        return .result(dialog: IntentDialog(stringLiteral: text))
    }
}
