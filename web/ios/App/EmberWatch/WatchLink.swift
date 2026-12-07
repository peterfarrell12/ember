import Foundation
import WatchConnectivity

/// The line to the iPhone app. What the phone says arrives as one piece of JSON (the latest always wins);
/// what the watch did is sent in the order it happened and is kept by the system until the phone has it,
/// so a session trained with the phone in a locker is handed over when the two next meet.
final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()

    private var waiting: [[String: Any]] = []
    private let queue = DispatchQueue(label: "ie.ember.app.watch.link")

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Send one thing the watch did. Before the line is up it waits here.
    func send(_ event: [String: Any]) {
        queue.async {
            guard WCSession.isSupported(), WCSession.default.activationState == .activated else {
                self.waiting.append(event)
                return
            }
            self.pass(event)
        }
    }

    private func pass(_ event: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: event),
            let json = String(data: data, encoding: .utf8)
        else { return }
        WCSession.default.transferUserInfo(["ev": json])
    }

    private func take(_ message: [String: Any]) {
        guard let json = message["json"] as? String, let data = json.data(using: .utf8),
            let payload = try? JSONDecoder().decode(WPayload.self, from: data)
        else { return }
        Task { @MainActor in WatchStore.shared.take(payload) }
    }

    func session(
        _ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?
    ) {
        guard activationState == .activated else { return }
        take(session.receivedApplicationContext)
        queue.async {
            let held = self.waiting
            self.waiting.removeAll()
            held.forEach { self.pass($0) }
        }
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        take(applicationContext)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        take(message)
    }
}
