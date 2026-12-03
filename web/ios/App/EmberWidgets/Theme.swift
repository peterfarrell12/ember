import SwiftUI
import WidgetKit

// The look every Ember widget shares: white or night green, one ember accent, the logo's ring as the day.
// No emoji, no gradients.

enum Brand {
    static func dyn(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
    static let ground = dyn(0xFFFFFF, 0x13241D)
    static let ink = dyn(0x0F1F1A, 0xF1F5F2)
    static let sub = dyn(0x5C6B65, 0x9FB0A8)
    static let track = dyn(0xE3E9E4, 0x24382F)
    static let ring = dyn(0x0F3D2E, 0x8FD9B9)
    static let chip = dyn(0xEEF2EE, 0x1B2F27)
    static let ember = dyn(0xFF6B36, 0xFF7A4A)
    static let onEmber = Color(UIColor(hex: 0x1B0D06))
    static let good = dyn(0x1F7A55, 0x6FCFA3)
    static let gold = dyn(0x9A6B12, 0xE2B659)

    /// Bricolage Grotesque at the logo's weight, with the system's face if the font file is missing.
    static func display(_ size: CGFloat) -> Font {
        UIFont(name: "BricolageGrotesque-Ember", size: size) != nil
            ? .custom("BricolageGrotesque-Ember", fixedSize: size)
            : .system(size: size, weight: .heavy, design: .default)
    }
    static func link(_ name: String, id: String = "") -> URL {
        URL(string: "ie.ember.app://w/" + name + (id.isEmpty ? "" : "?id=" + id))!
    }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

func fmt(_ n: Int) -> String {
    n.formatted(.number.locale(Locale(identifier: "en_IE")))
}
func hoursMinutes(_ h: Double) -> String {
    let m = Int((h * 60).rounded())
    return "\(m / 60) h \(m % 60) min"
}

/// The logo's ring: it fills with the day and the ember dot rides the front of it.
struct Ring: View {
    var progress: Double
    var width: CGFloat = 9
    var dot: Bool = true

    var body: some View {
        GeometryReader { g in
            let side = min(g.size.width, g.size.height)
            let p = min(max(progress, 0), 1)
            let r = (side - width * 1.9) / 2
            let a = Angle.degrees(p * 360 - 90)
            ZStack {
                Circle().stroke(Brand.track, lineWidth: width)
                    .frame(width: r * 2, height: r * 2)
                Circle().trim(from: 0, to: p)
                    .stroke(Brand.ring, style: StrokeStyle(lineWidth: width, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .frame(width: r * 2, height: r * 2)
                    .widgetAccentable()
                if dot {
                    Circle().fill(Brand.ember)
                        .frame(width: width * 1.7, height: width * 1.7)
                        .overlay(Circle().stroke(Brand.ground, lineWidth: width * 0.22))
                        .offset(x: r * CGFloat(cos(a.radians)), y: r * CGFloat(sin(a.radians)))
                        .widgetAccentable()
                }
            }
            .frame(width: g.size.width, height: g.size.height)
        }
        .aspectRatio(1, contentMode: .fit)
    }
}

/// A small heading in capitals.
struct Cap: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text.uppercased())
            .font(.system(size: 11, weight: .bold))
            .kerning(0.4)
            .foregroundStyle(Brand.sub)
            .lineLimit(1)
    }
}

struct Big: View {
    var text: String
    var size: CGFloat = 30
    init(_ text: String, size: CGFloat = 30) {
        self.text = text
        self.size = size
    }
    var body: some View {
        Text(text)
            .font(Brand.display(size))
            .monospacedDigit()
            .foregroundStyle(Brand.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
    }
}

struct Sub: View {
    var text: String
    var lines: Int
    init(_ text: String, lines: Int = 2) {
        self.text = text
        self.lines = lines
    }
    var body: some View {
        Text(text).font(.system(size: 12)).foregroundStyle(Brand.sub).lineLimit(lines).minimumScaleFactor(0.85)
    }
}

struct Bar: View {
    var value: Double
    var total: Double
    var height: CGFloat = 5
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Brand.track)
                Capsule().fill(Brand.ring)
                    .frame(width: g.size.width * CGFloat(total > 0 ? min(max(value / total, 0), 1) : 0))
                    .widgetAccentable()
            }
        }
        .frame(height: height)
    }
}

/// The ember dot beside a line of words.
struct Dot: View {
    var body: some View { Circle().fill(Brand.ember).frame(width: 7, height: 7).widgetAccentable() }
}

/// A row of a small table: a name on the left, a figure on the right.
struct Pair: View {
    var name: String
    var value: String
    var body: some View {
        HStack(spacing: 6) {
            Text(name).font(.system(size: 12)).foregroundStyle(Brand.sub).lineLimit(1)
            Spacer(minLength: 4)
            Text(value).font(.system(size: 12, weight: .semibold)).monospacedDigit().foregroundStyle(Brand.ink)
                .lineLimit(1)
        }
    }
}

/// What a widget says when it has nothing to draw.
struct Quiet: View {
    var title: String
    var text: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Cap(title)
            Text(text).font(.system(size: 13)).foregroundStyle(Brand.ink).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// A button's shape, for the few things a widget can do.
struct Chip: View {
    var text: String
    var strong: Bool = false
    var body: some View {
        Text(text)
            .font(.system(size: 12, weight: .semibold))
            .lineLimit(1)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .foregroundStyle(strong ? Brand.onEmber : Brand.ink)
            .background(RoundedRectangle(cornerRadius: 13, style: .continuous).fill(strong ? Brand.ember : Brand.chip))
    }
}

/// "Sample", wherever a sample client or an example figure is shown.
struct Mark: View {
    var text: String
    var body: some View {
        Text(text.uppercased())
            .font(.system(size: 9, weight: .bold))
            .kerning(0.4)
            .padding(.horizontal, 5).padding(.vertical, 2)
            .foregroundStyle(Brand.sub)
            .background(Capsule().fill(Brand.chip))
    }
}

extension View {
    /// The ground every home screen widget stands on.
    func emberGround() -> some View {
        containerBackground(for: .widget) { Brand.ground }
    }
}

/// Why there is nothing to show, in the person's words. Nil when there is something.
func quietReason(_ snap: Snapshot?, coach: Bool = false) -> String? {
    guard let snap, snap.signedIn else { return "Open Ember and sign in to fill this in." }
    if coach && snap.desk == nil { return "This one is for coaches. Open the coach view in Ember to use it." }
    return nil
}
let staleWords = "Open Ember to bring this up to date."

func weekdayName(_ key: String, now: Date) -> String {
    guard let d = EmberStore.date(key) else { return "" }
    if Calendar.current.isDate(d, inSameDayAs: now) { return "today" }
    if let t = Calendar.current.date(byAdding: .day, value: 1, to: now), Calendar.current.isDate(d, inSameDayAs: t) {
        return "tomorrow"
    }
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_IE")
    f.dateFormat = "EEEE"
    return f.string(from: d)
}
func clock(_ ms: Double) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_IE")
    f.dateFormat = "HH:mm"
    return f.string(from: Date(timeIntervalSince1970: ms / 1000))
}
