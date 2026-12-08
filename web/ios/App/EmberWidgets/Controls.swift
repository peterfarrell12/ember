import AppIntents
import SwiftUI
import WidgetKit

// Controls for Control Centre, the lock screen's corners and the Action button (iOS 18 and later):
// Talk to Ember, Scan a barcode, Photograph a meal, Add water, and Start or end a fast.
//
// What each does is in Shared/EmberIntents.swift, which the app is built with too: a control can only bring
// Ember to the front when its action is part of the app. Water and the fast do not open Ember.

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
struct PhotoControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ie.ember.control.photo") {
            ControlWidgetButton(action: OpenPhotoIntent()) {
                Label("Meal photo", systemImage: "camera")
            }
        }
        .displayName("Meal photo")
        .description("Open Ember's camera to log a meal from a photo.")
    }
}

@available(iOS 18.0, *)
struct WaterControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ie.ember.control.water") {
            ControlWidgetButton(action: AddWaterIntent()) {
                Label("Add water", systemImage: "drop.fill")
            }
        }
        .displayName("Add water")
        .description("Add a 250 ml glass of water to today, without opening Ember.")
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
