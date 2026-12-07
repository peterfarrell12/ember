import Capacitor
import UIKit

/// The app's one screen: Capacitor's web view, with Ember's own plugins added to it: the widgets, what was
/// shared to Ember from another app, the camera that measures a meal with the depth sensor, the
/// reader of period days from Apple Health, and the line to Ember on Apple Watch.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(EmberWidgetsPlugin())
        bridge?.registerPluginInstance(EmberSharePlugin())
        bridge?.registerPluginInstance(EmberDepthPlugin())
        bridge?.registerPluginInstance(EmberCyclePlugin())
        bridge?.registerPluginInstance(EmberWatchPlugin())
    }
}
