import AppIntents
import SwiftUI
import WidgetKit

// Controls for Control Centre, the lock screen's corners and the Action button (iOS 18 and later):
// Scan a barcode, Talk to Ember, and Start or end a fast.
//
// A control that opens Ember leaves a note of where to go (EmberStore.setLink) and brings the app to the
// front; the app reads the note as it wakes (widgets.js, widgetsDrain) and opens that screen.

@available(iOS 18.0, *)
struct OpenScanIntent: AppIntent {
    static var title: LocalizedStringResource = "Scan a barcode"
    static var description = IntentDescription("Opens Ember's barcode scanner.")
    static var openAppWhenRun: Bool = true
    func perform() async throws -> some IntentResult {
        EmberStore.setLink("scan")
        return .result()
    }
}

@available(iOS 18.0, *)
struct OpenTalkIntent: AppIntent {
    static var title: LocalizedStringResource = "Talk to Ember"
    static var description = IntentDescription("Opens Ember ready to listen, to log food by saying it.")
    static var openAppWhenRun: Bool = true
    func perform() async throws -> some IntentResult {
        EmberStore.setLink("talk")
        return .result()
    }
}

@available(iOS 18.0, *)
struct ScanControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ie.ember.control.scan") {
            ControlWidgetButton(action: OpenScanIntent()) {
                Label("Scan a barcode", systemImage: "barcode.viewfinder")
            }
        }
        .displayName("Scan a barcode")
        .description("Open Ember's barcode scanner.")
    }
}

@available(iOS 18.0, *)
struct TalkControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ie.ember.control.talk") {
            ControlWidgetButton(action: OpenTalkIntent()) {
                Label("Talk to Ember", systemImage: "mic.fill")
            }
        }
        .displayName("Talk to Ember")
        .description("Open Ember ready to listen.")
    }
}

@available(iOS 18.0, *)
struct FastValue: ControlValueProvider {
    var previewValue: Bool { false }
    func currentValue() async throws -> Bool { (EmberStore.load()?.fast?.start ?? 0) > 0 }
}

@available(iOS 18.0, *)
struct SetFastIntent: SetValueIntent {
    static var title: LocalizedStringResource = "Fast"
    @Parameter(title: "Fasting") var value: Bool
    func perform() async throws -> some IntentResult {
        let running = (EmberStore.load()?.fast?.start ?? 0) > 0
        if running != value { EmberStore.toggleFast() }
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}

@available(iOS 18.0, *)
struct FastControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ie.ember.control.fast", provider: FastValue()) { running in
            ControlWidgetToggle("Fast", isOn: running, action: SetFastIntent()) { on in
                Label(on ? "Fasting" : "Not fasting", systemImage: "timer")
            }
        }
        .displayName("Fast")
        .description("Start a fast, or end the one running. The fasting timer must be on in Ember.")
    }
}
