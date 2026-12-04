import UIKit
import UniformTypeIdentifiers

/// Ember in the share sheet. A recipe page shared from Safari or another app is handed to Ember: the link
/// (and from Safari the page's own recipe data, read by GetRecipe.js) is left in the app group, Ember is
/// opened, and the app reads the recipe, matches the ingredients and shows them to check (04d-share.js).
/// Nothing is sent anywhere from here, and nothing is kept once the app has taken it.
final class ShareViewController: UIViewController {
    private let green = UIColor(red: 15 / 255, green: 61 / 255, blue: 46 / 255, alpha: 1)
    private let paper = UIColor(red: 236 / 255, green: 239 / 255, blue: 234 / 255, alpha: 1)
    private let status = UILabel()
    private let button = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.black.withAlphaComponent(0.35)
        layOut()
        Task { await gather() }
    }

    // MARK: what was shared

    private func gather() async {
        var url = ""
        var text = ""
        var title = ""
        var ld = ""
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        for item in items {
            if title.isEmpty, let t = item.attributedContentText?.string { title = t }
            for provider in item.attachments ?? [] {
                // Safari: what GetRecipe.js handed over
                if provider.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier),
                    let dict = try? await provider.loadItem(forTypeIdentifier: UTType.propertyList.identifier)
                        as? NSDictionary,
                    let page = dict[NSExtensionJavaScriptPreprocessingResultsKey] as? NSDictionary
                {
                    if let u = page["url"] as? String, url.isEmpty { url = u }
                    if let t = page["title"] as? String, !t.isEmpty { title = t }
                    if let l = page["ld"] as? String { ld = l }
                }
                if url.isEmpty, provider.hasItemConformingToTypeIdentifier(UTType.url.identifier),
                    let u = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL,
                    u.scheme == "http" || u.scheme == "https"
                {
                    url = u.absoluteString
                }
                if text.isEmpty, provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
                    let t = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String
                {
                    text = t
                }
            }
        }
        await MainActor.run { self.hand(url: url, text: text, title: title, ld: ld) }
    }

    private func hand(url: String, text: String, title: String, ld: String) {
        guard !url.isEmpty || !text.isEmpty else {
            status.text = "There was no link or text to bring into Ember."
            button.isHidden = false
            return
        }
        EmberShareBox.put(url: url, text: text, title: title, ld: ld)
        if openEmber() {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.done() }
        } else {
            // the phone would not open Ember from here: it is waiting there all the same
            status.text = "Saved. Open Ember to check the recipe."
            button.isHidden = false
        }
    }

    /// Opens the app at ie.ember.app://share. A share extension has no direct way to open its own app, so
    /// this asks the application object further up the chain. If the phone refuses, the share is still
    /// waiting in the app group and Ember reads it when it is next opened.
    private func openEmber() -> Bool {
        guard let url = URL(string: EmberShareBox.appURL) else { return false }
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        var responder: UIResponder? = self
        while let current = responder {
            if NSStringFromClass(type(of: current)) == "UIApplication", current.responds(to: selector),
                let method = current.method(for: selector)
            {
                typealias Open = @convention(c) (AnyObject, Selector, NSURL, NSDictionary, AnyObject?) -> Void
                unsafeBitCast(method, to: Open.self)(current, selector, url as NSURL, NSDictionary(), nil)
                return true
            }
            responder = current.next
        }
        return false
    }

    @objc private func done() {
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }

    // MARK: the card

    private func layOut() {
        let card = UIView()
        card.backgroundColor = green
        card.layer.cornerRadius = 22
        card.layer.cornerCurve = .continuous
        card.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(card)

        let name = UILabel()
        name.text = "Ember"
        name.textColor = paper
        name.font = .systemFont(ofSize: 22, weight: .bold)

        status.text = "Bringing the recipe into Ember"
        status.textColor = paper.withAlphaComponent(0.85)
        status.font = .preferredFont(forTextStyle: .subheadline)
        status.adjustsFontForContentSizeCategory = true
        status.numberOfLines = 0
        status.textAlignment = .center

        button.setTitle("Done", for: .normal)
        button.setTitleColor(green, for: .normal)
        button.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        button.backgroundColor = paper
        button.layer.cornerRadius = 12
        button.contentEdgeInsets = UIEdgeInsets(top: 10, left: 28, bottom: 10, right: 28)
        button.isHidden = true
        button.addTarget(self, action: #selector(done), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [name, status, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(stack)

        NSLayoutConstraint.activate([
            card.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            card.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 32),
            card.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -32),
            card.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            card.widthAnchor.constraint(lessThanOrEqualToConstant: 320),
            card.widthAnchor.constraint(greaterThanOrEqualToConstant: 240),
            stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 24),
            stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -24),
            stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20),
            stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
        ])
    }
}
