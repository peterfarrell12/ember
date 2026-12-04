import Capacitor
import UIKit

/// The app's one screen: Capacitor's web view, with Ember's own plugins added to it: the widgets, and what
/// was shared to Ember from another app.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(EmberWidgetsPlugin())
        bridge?.registerPluginInstance(EmberSharePlugin())
    }
}
