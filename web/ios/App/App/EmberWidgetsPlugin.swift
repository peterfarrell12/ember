import Capacitor
import Foundation
import WidgetKit

#if canImport(ActivityKit)
    import ActivityKit
#endif

/// The bridge between the web app and the widgets: the app hands over its summary, collects what was tapped
/// on a widget, and shows the session under way on the lock screen. The JavaScript side is
/// web/src/app/widgets.js.
@objc(EmberWidgetsPlugin)
public class EmberWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EmberWidgetsPlugin"
    public let jsName = "EmberWidgets"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "put", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drain", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "key", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "workout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endWorkout", returnType: CAPPluginReturnPromise),
    ]

    @objc func put(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.reject("json is missing") }
        EmberStore.putRaw(json)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    /// The counts-only key a coach's widgets ask the server with, or an empty string to take it away.
    @objc func key(_ call: CAPPluginCall) {
        EmberStore.setCounts(call.getString("json") ?? "")
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func drain(_ call: CAPPluginCall) {
        call.resolve(["json": EmberStore.drain(), "link": EmberStore.takeLink()])
    }

    @objc func workout(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let data = json.data(using: .utf8),
            let m = try? JSONDecoder().decode(WorkoutMessage.self, from: data)
        else { return call.reject("json is missing") }
        if #available(iOS 16.2, *) {
            Task {
                await WorkoutLive.show(m)
                call.resolve()
            }
        } else {
            call.resolve()
        }
    }

    @objc func endWorkout(_ call: CAPPluginCall) {
        if #available(iOS 16.2, *) {
            Task {
                await WorkoutLive.end()
                call.resolve()
            }
        } else {
            call.resolve()
        }
    }
}

@available(iOS 16.2, *)
enum WorkoutLive {
    static func show(_ m: WorkoutMessage) async {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let rest = m.restEnd > 0 ? Date(timeIntervalSince1970: m.restEnd / 1000) : nil
        let state = WorkoutAttributes.ContentState(
            ex: m.ex, set: m.set, sets: m.sets, load: m.load, next: m.next, exI: m.exI, exN: m.exN, done: m.done,
            restEnd: rest, restTotal: m.restTotal, label: m.label)
        // when the rest runs out the phone marks it stale by itself, and the view says "Go" instead of 0:00
        let content = ActivityContent(state: state, staleDate: rest)
        if let running = Activity<WorkoutAttributes>.activities.first {
            await running.update(content)
            return
        }
        let attrs = WorkoutAttributes(name: m.name, start: Date(timeIntervalSince1970: m.start / 1000))
        _ = try? Activity.request(attributes: attrs, content: content, pushType: nil)
    }

    static func end() async {
        for a in Activity<WorkoutAttributes>.activities {
            await a.end(nil, dismissalPolicy: .immediate)
        }
    }
}
