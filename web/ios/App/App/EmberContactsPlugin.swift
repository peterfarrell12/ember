import Capacitor
import ContactsUI
import Foundation

/// Lets a coach pick one contact as a lead in Sales. It shows the system's own contact picker, which runs
/// outside Ember: iOS hands back only the contact the person chose, so Ember never asks to read the address
/// book and reads nothing else in it. Nothing is kept here. The JavaScript side is web/src/app/contacts.js.
@objc(EmberContactsPlugin)
public class EmberContactsPlugin: CAPPlugin, CAPBridgedPlugin, CNContactPickerDelegate {
    public let identifier = "EmberContactsPlugin"
    public let jsName = "EmberContacts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise)
    ]
    private var waiting: CAPPluginCall?

    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { return call.resolve([:]) }
            if let old = self.waiting { old.resolve([:]) }
            self.waiting = call
            let picker = CNContactPickerViewController()
            picker.delegate = self
            vc.present(picker, animated: true)
        }
    }

    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contact: CNContact) {
        let name = CNContactFormatter.string(from: contact, style: .fullName) ?? ""
        waiting?.resolve([
            "name": name,
            "given": contact.givenName,
            "family": contact.familyName,
            "phones": contact.phoneNumbers.prefix(5).map { $0.value.stringValue },
            "emails": contact.emailAddresses.prefix(5).map { String($0.value) },
        ])
        waiting = nil
    }

    public func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
        waiting?.resolve([:])
        waiting = nil
    }
}
