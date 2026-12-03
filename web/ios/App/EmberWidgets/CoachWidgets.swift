import AppIntents
import SwiftUI
import WidgetKit

// Widgets for a coach: Desk, Day ahead, Check-ins, Messages, Habits and One client.
//
// A home screen is seen by whoever is beside the phone. So a client is named by first name and initial (the
// summary carries nothing more), no client's weight, food or health figure is ever shown, and the lock
// screen versions carry numbers only. A sample client is marked Sample, as in the app.

/// Shows the content when a coach's desk is in the summary, or says why there is none.
struct DeskGate<Content: View>: View {
    let entry: EmberEntry
    let title: String
    @ViewBuilder var content: (Snapshot.Desk) -> Content
    var body: some View {
        if let why = quietReason(entry.snap, coach: true) {
            Quiet(title: title, text: why)
        } else if let desk = entry.snap?.desk {
            content(desk)
        }
    }
}

private func updated(_ entry: EmberEntry) -> String {
    guard let at = entry.snap?.at else { return "" }
    let then = Date(timeIntervalSince1970: at / 1000)
    return Calendar.current.isDate(then, inSameDayAs: entry.date)
        ? "As of \(clock(at))" : "As of \(weekdayName(EmberStore.dayKey(then), now: entry.date))"
}
/// The small widget's rows: each count that is not zero, as a number and what it counts.
private func deskRows(_ k: Snapshot.Desk) -> [(n: Int, one: String, many: String)] {
    [(k.ck, "check-in", "check-ins"), (k.msg, "message", "messages"), (k.late, "late", "late"), (k.other, "more", "more")]
        .filter { $0.0 > 0 }.map { (n: $0.0, one: $0.1, many: $0.2) }
}
/// The share of this week's check-ins that are in, for the ring.
private func deskRing(_ k: Snapshot.Desk) -> Double {
    k.week.of > 0 ? Double(k.week.in) / Double(k.week.of) : (k.todo == 0 ? 1 : 0)
}

// MARK: Desk

struct DeskWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.desk", provider: SnapProvider()) { DeskView(entry: $0) }
            .configurationDisplayName("Coach: Desk")
            .description("How many things need you: check-ins to review, messages, check-ins gone late.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

/// A number, then what it counts, as one short row.
struct CountRow: View {
    var n: Int
    var one: String
    var many: String
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Text("\(n)").font(.system(size: 12, weight: .semibold)).monospacedDigit().foregroundStyle(Brand.ink)
                .frame(minWidth: 14, alignment: .trailing)
            Text(n == 1 ? one : many).font(.system(size: 12)).foregroundStyle(Brand.sub).lineLimit(1)
        }
    }
}

struct DeskView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        let desk = entry.snap?.signedIn == true ? entry.snap?.desk : nil
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                if let k = desk {
                    VStack(spacing: -2) {
                        Text("\(k.todo)").font(.system(size: 20, weight: .bold)).widgetAccentable()
                        Text("to do").font(.system(size: 9, weight: .semibold))
                    }
                } else {
                    Image(systemName: "tray")
                }
            }
            .widgetURL(Brand.link("desk"))
        case .accessoryInline:
            // numbers only: a lock screen never names a client
            if let k = desk {
                Text(k.todo == 0 ? "Nothing waiting" : "\(k.todo) to do · \(k.ck) check-in\(k.ck == 1 ? "" : "s")")
            } else {
                Text("Open Ember")
            }
        case .accessoryRectangular:
            if let k = desk {
                VStack(alignment: .leading, spacing: 2) {
                    Text(k.todo == 0 ? "Nothing waiting" : "\(k.todo) to do").font(.headline).widgetAccentable()
                    Text("\(k.ck) check-in\(k.ck == 1 ? "" : "s") in · \(k.msg) message\(k.msg == 1 ? "" : "s")")
                    if k.late > 0 { Text("\(k.late) late") }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .widgetURL(Brand.link("desk"))
            } else {
                Text("For coaches. Open the coach view in Ember.")
            }
        case .systemMedium:
            DeskGate(entry: entry, title: "Needs you") { k in
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 14) {
                        Ring(progress: deskRing(k)).frame(width: 84, height: 84)
                        VStack(alignment: .leading, spacing: 4) {
                            Cap("Needs you")
                            HStack(alignment: .firstTextBaseline, spacing: 5) {
                                Big("\(k.todo)")
                                Sub("to do")
                            }
                            Pair(name: "Check-ins to review", value: "\(k.ck)")
                            Pair(name: "Messages", value: "\(k.msg)")
                            Pair(name: "Check-ins gone late", value: "\(k.late)")
                        }
                    }
                    Spacer(minLength: 6)
                    Sub(k.week.of > 0 ? "\(k.week.in) of \(k.week.of) check-ins in · \(updated(entry))" : updated(entry))
                }
            }
            .widgetURL(Brand.link("desk"))
            .emberGround()
        default:
            DeskGate(entry: entry, title: "Needs you") { k in
                VStack(alignment: .leading, spacing: 0) {
                    Cap("Needs you")
                    HStack(spacing: 10) {
                        Ring(progress: deskRing(k), width: 6).frame(width: 46, height: 46)
                        VStack(alignment: .leading, spacing: 1) {
                            Big("\(k.todo)", size: 24)
                            Sub("to do")
                        }
                    }
                    .padding(.top, 6)
                    Spacer(minLength: 4)
                    let rows = deskRows(k)
                    if rows.isEmpty {
                        Sub("Nothing is waiting for you.")
                    } else {
                        VStack(alignment: .leading, spacing: 2) {
                            ForEach(rows, id: \.one) { r in CountRow(n: r.n, one: r.one, many: r.many) }
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .widgetURL(Brand.link("desk"))
            .emberGround()
        }
    }
}

// MARK: Day ahead

struct DayAheadWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.dayahead", provider: SnapProvider()) { DayAheadView(entry: $0) }
            .configurationDisplayName("Coach: Day ahead")
            .description("Today's calls, the week's check-ins, and who is waiting on you.")
            .supportedFamilies([.systemMedium, .systemLarge])
    }
}

struct DayAheadView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry

    private func calls(_ k: Snapshot.Desk) -> [Snapshot.Desk.Call] {
        let now = entry.date.timeIntervalSince1970 * 1000
        return k.calls.filter { $0.at > now - 1_800_000 }
    }
    private func callRow(_ c: Snapshot.Desk.Call) -> some View {
        let day = EmberStore.dayKey(Date(timeIntervalSince1970: c.at / 1000))
        let today = day == EmberStore.dayKey(entry.date)
        return HStack(spacing: 8) {
            Text(clock(c.at)).font(.system(size: 13, weight: .bold)).monospacedDigit().foregroundStyle(Brand.ink)
            Text("\(c.label)\(c.n.isEmpty ? "" : " · \(c.n)")\(today ? "" : " · tomorrow")")
                .font(.system(size: 13)).foregroundStyle(Brand.ink).lineLimit(1)
        }
    }
    private func waitRow(_ r: Snapshot.Desk.Row) -> some View {
        HStack(spacing: 7) {
            Dot()
            Text("\(r.n) · \(r.what)").font(.system(size: 13)).foregroundStyle(Brand.ink).lineLimit(1)
            if r.sample { Mark(text: "Sample") }
        }
    }
    private var heading: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_IE")
        f.dateFormat = "EEEE"
        return "Today · " + f.string(from: entry.date)
    }

    var body: some View {
        DeskGate(entry: entry, title: "Day ahead") { k in
            let cs = calls(k)
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Cap(heading)
                    Spacer()
                    Sub(updated(entry))
                }
                if family == .systemMedium {
                    VStack(alignment: .leading, spacing: 6) {
                        if let c = cs.first { callRow(c) }
                        ForEach(Array(k.rows.prefix(cs.isEmpty ? 3 : 2).enumerated()), id: \.offset) { _, r in waitRow(r) }
                        if cs.isEmpty && k.rows.isEmpty {
                            Text("No calls today and nothing is waiting for you.")
                                .font(.system(size: 13)).foregroundStyle(Brand.ink)
                        }
                    }
                    .padding(.top, 9)
                    Spacer(minLength: 0)
                } else {
                    VStack(alignment: .leading, spacing: 7) {
                        if cs.isEmpty {
                            Sub("No calls booked for today or tomorrow.")
                        } else {
                            ForEach(Array(cs.prefix(3).enumerated()), id: \.offset) { _, c in callRow(c) }
                        }
                    }
                    .padding(.top, 9)
                    Cap("Check-ins").padding(.top, 14)
                    HStack(spacing: 10) {
                        Bar(value: Double(k.week.in), total: Double(max(k.week.of, 1)), height: 8)
                        Text("\(k.week.in) of \(k.week.of)").font(.system(size: 13, weight: .bold)).monospacedDigit()
                            .foregroundStyle(Brand.ink)
                    }
                    .padding(.top, 8)
                    Sub("\(k.week.review) to review · \(k.week.late) late · \(k.week.due) still due").padding(.top, 4)
                    Cap("Waiting on you").padding(.top, 14)
                    VStack(alignment: .leading, spacing: 7) {
                        if k.rows.isEmpty {
                            Sub("Nothing is waiting for you.")
                        } else {
                            ForEach(Array(k.rows.prefix(cs.count > 1 ? 3 : 4).enumerated()), id: \.offset) { _, r in waitRow(r) }
                        }
                    }
                    .padding(.top, 8)
                    Spacer(minLength: 8)
                    HStack(spacing: 8) {
                        Link(destination: Brand.link("desk")) { Chip(text: "Open To do", strong: true) }
                        Link(destination: Brand.link("messages")) { Chip(text: "Messages") }
                    }
                }
            }
        }
        .widgetURL(Brand.link("desk"))
        .emberGround()
    }
}

// MARK: Check-ins

struct CheckinsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.checkins", provider: SnapProvider()) { CheckinsView(entry: $0) }
            .configurationDisplayName("Coach: Check-ins")
            .description("Where your clients' check-ins stand: in, to review, late and still due.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct CheckinsView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        DeskGate(entry: entry, title: "Check-ins") { k in
            if k.week.of == 0 {
                Quiet(title: "Check-ins", text: "No client has a check-in set yet. Set one from a client's page.")
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    Cap("Check-ins")
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Big("\(k.week.in)")
                        Sub("of \(k.week.of) in")
                        if family == .systemMedium {
                            Spacer()
                            Sub(updated(entry))
                        }
                    }
                    .padding(.top, 8)
                    Spacer(minLength: 4)
                    Bar(value: Double(k.week.in), total: Double(k.week.of), height: family == .systemMedium ? 8 : 5)
                    if family == .systemMedium {
                        HStack {
                            Pair(name: "To review", value: "\(k.week.review)")
                            Divider().frame(height: 12)
                            Pair(name: "Late", value: "\(k.week.late)")
                            Divider().frame(height: 12)
                            Pair(name: "Still due", value: "\(k.week.due)")
                        }
                        .padding(.top, 10)
                    } else {
                        Sub("\(k.week.review) to review · \(k.week.late) late").padding(.top, 8)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .widgetURL(Brand.link("checkins"))
        .emberGround()
    }
}

// MARK: Messages

struct MessagesWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.messages", provider: SnapProvider()) { MessagesView(entry: $0) }
            .configurationDisplayName("Coach: Messages")
            .description("How many messages are unread and who from. Never the words.")
            .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}

struct MessagesView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                if let k = entry.snap?.desk, entry.snap?.signedIn == true {
                    VStack(spacing: -1) {
                        Image(systemName: "bubble.left.fill").font(.system(size: 11))
                        Text("\(k.unread)").font(.system(size: 18, weight: .bold)).widgetAccentable()
                    }
                } else {
                    Image(systemName: "bubble.left")
                }
            }
            .widgetURL(Brand.link("messages"))
        default:
            DeskGate(entry: entry, title: "Messages") { k in
                VStack(alignment: .leading, spacing: 0) {
                    Cap("Messages")
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Big("\(k.unread)", size: 40)
                        Sub("unread")
                    }
                    .padding(.top, 6)
                    Spacer(minLength: 0)
                    if k.unread == 0 {
                        Sub("All read. \(updated(entry)).")
                    } else {
                        HStack(alignment: .top, spacing: 6) {
                            Dot().padding(.top, 4)
                            Sub("From " + k.from.joined(separator: ", "))
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .widgetURL(Brand.link("messages"))
            .emberGround()
        }
    }
}

// MARK: Habits

struct HabitsDeskWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.habitsdesk", provider: SnapProvider()) { HabitsDeskView(entry: $0) }
            .configurationDisplayName("Coach: Habits")
            .description("Across your clients: habits on a run, slipping and built. Counts only.")
            .supportedFamilies([.systemSmall])
    }
}

struct HabitsDeskView: View {
    let entry: EmberEntry
    var body: some View {
        DeskGate(entry: entry, title: "Habits") { k in
            if let h = k.hab {
                VStack(alignment: .leading, spacing: 0) {
                    Cap("Habits")
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Big("\(h.run)", size: 34)
                        Sub("of \(h.set) on a run")
                    }
                    .padding(.top, 6)
                    Spacer(minLength: 4)
                    Bar(value: Double(h.run), total: Double(h.set))
                    Sub("\(h.slip) slipping · \(h.built) built").padding(.top, 8)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Quiet(title: "Habits", text: "No client has a habit set yet.")
            }
        }
        .widgetURL(Brand.link("habits"))
        .emberGround()
    }
}

// MARK: One client

struct ClientEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Client"
    static var defaultQuery = ClientQuery()
    var id: String
    var name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct ClientQuery: EntityQuery {
    private func all() -> [ClientEntity] {
        (EmberStore.load()?.desk?.clients ?? []).map { ClientEntity(id: $0.id, name: $0.n + ($0.sample ? " (sample)" : "")) }
    }
    func entities(for identifiers: [String]) async throws -> [ClientEntity] {
        all().filter { identifiers.contains($0.id) }
    }
    func suggestedEntities() async throws -> [ClientEntity] { all() }
    func defaultResult() async -> ClientEntity? { all().first }
}

struct PickClientIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Choose a client"
    static var description = IntentDescription("The client this widget follows.")
    @Parameter(title: "Client") var client: ClientEntity?
}

struct ClientEntry: TimelineEntry {
    let date: Date
    let snap: Snapshot?
    let clientId: String?
}

struct ClientProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> ClientEntry { ClientEntry(date: Date(), snap: .example, clientId: "x") }
    func snapshot(for configuration: PickClientIntent, in context: Context) async -> ClientEntry {
        context.isPreview
            ? ClientEntry(date: Date(), snap: .example, clientId: "x")
            : ClientEntry(date: Date(), snap: EmberStore.load(), clientId: configuration.client?.id)
    }
    func timeline(for configuration: PickClientIntent, in context: Context) async -> Timeline<ClientEntry> {
        let snap = EmberStore.load()
        return Timeline(
            entries: emberEntries(snap).map { ClientEntry(date: $0.date, snap: snap, clientId: configuration.client?.id) },
            policy: .atEnd)
    }
}

struct OneClientWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ie.ember.client", intent: PickClientIntent.self, provider: ClientProvider()) {
            OneClientView(entry: $0)
        }
        .configurationDisplayName("Coach: One client")
        .description("A client you choose: their check-in, sessions and days logged, where they share them.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct OneClientView: View {
    @Environment(\.widgetFamily) var family
    let entry: ClientEntry

    private func tone(_ t: String) -> Color { t == "good" ? Brand.good : t == "bad" ? Brand.ember : t == "gold" ? Brand.gold : Brand.sub }

    var body: some View {
        DeskGate(entry: EmberEntry(date: entry.date, snap: entry.snap), title: "Client") { k in
            if let c = k.clients.first(where: { $0.id == entry.clientId }) ?? (entry.clientId == nil ? k.clients.first : nil) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        Cap("Client")
                        Spacer()
                        if c.sample { Mark(text: "Sample") }
                    }
                    Text(c.n).font(Brand.display(20)).foregroundStyle(Brand.ink).lineLimit(1).minimumScaleFactor(0.7)
                        .padding(.top, 6)
                    if !c.ck.isEmpty {
                        HStack(spacing: 6) {
                            Circle().fill(tone(c.tone)).frame(width: 7, height: 7)
                            Sub("Check-in: \(c.ck.prefix(1).lowercased() + c.ck.dropFirst())")
                        }
                        .padding(.top, 3)
                    }
                    Spacer(minLength: 4)
                    if family == .systemMedium {
                        HStack(spacing: 16) {
                            Pair(name: "Days logged, last 7", value: c.logged < 0 ? "Not shared" : "\(c.logged)")
                            Pair(name: "Sessions", value: c.sess < 0 ? "Not shared" : "\(c.sess)")
                        }
                    } else {
                        Pair(name: "Days logged", value: c.logged < 0 ? "Not shared" : "\(c.logged) of 7")
                        Pair(name: "Sessions", value: c.sess < 0 ? "Not shared" : "\(c.sess)").padding(.top, 3)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .widgetURL(Brand.link("client", id: c.id))
            } else {
                Quiet(title: "Client", text: "Press and hold this widget, then Edit Widget, to choose a client.")
            }
        }
        .emberGround()
    }
}
