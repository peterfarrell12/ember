import Capacitor
import UIKit

/// The app's one screen: Capacitor's web view, with Ember's own plugin for the widgets added to it.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(EmberWidgetsPlugin())
    }
}
