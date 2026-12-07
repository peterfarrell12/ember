import Capacitor
import Foundation
import HealthKit
import WatchConnectivity

/// The bridge between the web app and Ember on Apple Watch: the app hands over what the watch should know
/// (today's session, the one under way), and collects what the watch did. The JavaScript side is
/// web/src/app/watch.js; the watch app is in web/ios/App/EmberWatch.
@objc(EmberWatchPlugin)
public class EmberWatchPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EmberWatchPlugin"
    public let jsName = "EmberWatch"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "put", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drain", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        PhoneWatchLink.shared.onEvent = { [weak self] in
            self?.notifyListeners("event", data: [:])
        }
    }

    @objc func put(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.reject("json is missing") }
        PhoneWatchLink.shared.put(json)
        call.resolve()
    }

    @objc func drain(_ call: CAPPluginCall) {
        call.resolve(["json": PhoneWatchLink.shared.drain()])
    }
}

/// The phone's end of the line to the watch. It is started when the app starts, so that what the watch
/// sends while Ember is shut is kept (in the app group, with what the widgets collect) until the app next
/// opens and takes it. With no watch paired, or Ember not on it, nothing is sent.
final class PhoneWatchLink: NSObject, WCSessionDelegate {
    static let shared = PhoneWatchLink()

    var onEvent: (() -> Void)?

    private static let key = "ember.watch.events"
    private let box = UserDefaults(suiteName: "group.ie.ember.app") ?? .standard
    private let queue = DispatchQueue(label: "ie.ember.app.watch.link")
    private var latest: String?
    private var woke = 0.0

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Tell the watch. The latest always wins: it is left for the watch to find when it wakes, and sent
    /// straight away when the watch app is open.
    func put(_ json: String) {
        queue.async {
            self.latest = json
            self.pass()
        }
    }

    private func pass() {
        guard WCSession.isSupported(), let json = latest else { return }
        let s = WCSession.default
        guard s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { return }
        try? s.updateApplicationContext(["json": json])
        if s.isReachable { s.sendMessage(["json": json], replyHandler: nil, errorHandler: nil) }
        wake(json)
    }

    /// A session just begun on the phone opens Ember on the watch, so the wrist follows without being asked.
    private func wake(_ json: String) {
        guard let data = json.data(using: .utf8),
            let all = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let live = all["live"] as? [String: Any], let start = live["start"] as? Double, start != woke
        else { return }
        woke = start
        // only one begun in the last ten minutes: a session left open for days does not start a workout
        guard Date().timeIntervalSince1970 * 1000 - start < 600_000, HKHealthStore.isHealthDataAvailable() else {
            return
        }
        let config = HKWorkoutConfiguration()
        config.activityType = (live["kind"] as? String) == "rehab" ? .flexibility : .traditionalStrengthTraining
        config.locationType = .indoor
        HKHealthStore().startWatchApp(with: config) { _, _ in }
    }

    /// What the watch did since the app last asked, as a JSON list. It is forgotten once taken.
    func drain() -> String {
        queue.sync { () -> String in
            let list = box.stringArray(forKey: Self.key) ?? []
            box.removeObject(forKey: Self.key)
            return "[" + list.joined(separator: ",") + "]"
        }
    }

    private func keep(_ message: [String: Any]) {
        guard let json = message["ev"] as? String else { return }
        queue.async {
            var list = self.box.stringArray(forKey: Self.key) ?? []
            list.append(json)
            self.box.set(Array(list.suffix(600)), forKey: Self.key)
            DispatchQueue.main.async { self.onEvent?() }
        }
    }

    func session(
        _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?
    ) {
        queue.async { self.pass() }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        WCSession.default.activate()
    }

    func sessionWatchStateDidChange(_ session: WCSession) {
        queue.async { self.pass() }
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        keep(userInfo)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        keep(message)
    }
}
