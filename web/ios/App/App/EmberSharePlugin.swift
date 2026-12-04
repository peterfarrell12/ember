import Capacitor
import Foundation

/// Hands the web app what was shared to Ember from another app (a recipe page from Safari's share sheet).
/// The share extension (EmberShare) leaves it in the app group; this takes it out, once.
/// The JavaScript side is sharedTake in web/src/app/native.js.
@objc(EmberSharePlugin)
public class EmberSharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EmberSharePlugin"
    public let jsName = "EmberShare"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise)
    ]

    @objc func take(_ call: CAPPluginCall) {
        guard let box = EmberShareBox.take() else { return call.resolve([:]) }
        call.resolve([
            "url": box["url"] as? String ?? "",
            "text": box["text"] as? String ?? "",
            "title": box["title"] as? String ?? "",
            "ld": box["ld"] as? String ?? "",
        ])
    }
}
