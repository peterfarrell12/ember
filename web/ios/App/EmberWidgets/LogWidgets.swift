import AppIntents
import SwiftUI
import WidgetKit

// Widgets that log: Say it (one touch into voice), Usuals (a usual food logged in a tap, without opening
// Ember) and Protein (what is left today).

// MARK: Say it

struct SayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.say", provider: SnapProvider()) { SayView(entry: $0) }
            .configurationDisplayName("Say it")
            .description("One touch opens Ember already listening. Say what you had and it is logged.")
            .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryInline])
    }
}

struct SayView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "mic.fill").font(.title2).widgetAccentable()
            }
            .widgetURL(Brand.link("talk"))
        case .accessoryInline:
            Label("Say what you had", systemImage: "mic.fill").widgetURL(Brand.link("talk"))
        default:
            Group {
                if let why = quietReason(entry.snap) {
                    Quiet(title: "Say it", text: why)
                } else {
                    let waiting = EmberStore.saidWaiting()
                    VStack(alignment: .leading, spacing: 0) {
                        Cap("Say it")
                        Spacer(minLength: 0)
                        ZStack {
                            Circle().fill(Brand.ember).widgetAccentable()
                            Image(systemName: "mic.fill").font(.system(size: 26, weight: .semibold))
                                .foregroundStyle(Brand.onEmber)
                        }
                        .frame(width: 62, height: 62)
                        .frame(maxWidth: .infinity)
                        Spacer(minLength: 0)
                        if waiting > 0 {
                            Sub(waiting == 1 ? "1 note waiting. Open Ember to log it." : "\(waiting) notes waiting. Open Ember to log them.")
                        } else {
                            Text("Tap and say what you had").font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(Brand.ink).lineLimit(2).minimumScaleFactor(0.85)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .widgetURL(Brand.link("talk"))
            .emberGround()
        }
    }
}

// MARK: Usuals

struct UsualsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.usuals", provider: SnapProvider()) { UsualsView(entry: $0) }
            .configurationDisplayName("Usuals")
            .description("The foods you usually have at this meal. One tap logs one at your usual amount, without opening Ember.")
            .supportedFamilies([.systemMedium, .systemLarge])
    }
}

struct UsualRow: View {
    let food: Snapshot.Usual
    let meal: String
    let count: Int
    var body: some View {
        Button(intent: LogUsualIntent(id: food.id, meal: meal)) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(food.n).font(.system(size: 13, weight: .semibold)).foregroundStyle(Brand.ink).lineLimit(1)
                    HStack(spacing: 5) {
                        Text("\(food.s) · \(fmt(food.kcal)) kcal · \(food.p) g protein")
                            .font(.system(size: 11)).monospacedDigit().foregroundStyle(Brand.sub).lineLimit(1)
                        if food.est == true { Mark(text: "Estimate") }
                    }
                }
                Spacer(minLength: 4)
                if count > 0 {
                    Text(count == 1 ? "Added" : "Added × \(count)")
                        .font(.system(size: 11, weight: .semibold)).foregroundStyle(Brand.good).lineLimit(1)
                }
                ZStack {
                    Circle().fill(count > 0 ? Brand.ring : Brand.chip)
                    Image(systemName: count > 0 ? "checkmark" : "plus").font(.system(size: 12, weight: .bold))
                        .foregroundStyle(count > 0 ? Brand.ground : Brand.ink)
                }
                .frame(width: 26, height: 26)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

struct UsualsView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        DayGate(entry: entry, title: "Usuals") { snap, d in
            let meal = EmberStore.mealNow(entry.date)
            let large = family == .systemLarge
            let rows = EmberStore.usuals(snap, at: entry.date, limit: large ? 6 : 3)
            let tapped = EmberStore.usualTapped()
            let any = tapped.values.reduce(0, +) > 0
            let left = d.target - d.eaten
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 8) {
                    Cap(
                        (snap.usual ?? []).contains(where: { $0.m == meal })
                            ? "Usual " + EmberStore.mealName(meal).lowercased() : "Your usuals")
                    Spacer()
                    Sub(left >= 0 ? "\(fmt(left)) kcal left" : "\(fmt(-left)) kcal over", lines: 1)
                    // a medium widget has no room for a row of buttons: Undo sits in the heading
                    if any && !large {
                        Button(intent: UndoUsualIntent()) {
                            Text("Undo").font(.system(size: 11, weight: .semibold)).foregroundStyle(Brand.ink)
                                .padding(.horizontal, 9).padding(.vertical, 3)
                                .background(Capsule().fill(Brand.chip))
                        }
                        .buttonStyle(.plain)
                    }
                }
                if rows.isEmpty {
                    Text("Foods you log often will show here, ready to add in one tap.")
                        .font(.system(size: 13)).foregroundStyle(Brand.ink).padding(.top, 8)
                    Spacer(minLength: 0)
                } else {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(rows, id: \.id) { u in
                            UsualRow(food: u, meal: meal, count: tapped[u.id] ?? 0)
                                .frame(minHeight: 30, maxHeight: large ? 46 : 36)
                        }
                    }
                    .padding(.top, 5)
                    Spacer(minLength: 0)
                    if large {
                        HStack(spacing: 8) {
                            if any {
                                Button(intent: UndoUsualIntent()) { Chip(text: "Undo") }.buttonStyle(.plain)
                            }
                            Link(destination: Brand.link("search")) { Chip(text: "Search") }
                            Link(destination: Brand.link("talk")) { Chip(text: "Say it", strong: true) }
                        }
                        Sub(
                            any
                                ? "Added here. It joins your diary when you next open Ember."
                                : "One tap logs a food at your usual amount.", lines: 1
                        )
                        .padding(.top, 8)
                    }
                }
            }
        }
        .widgetURL(Brand.link("today"))
        .emberGround()
    }
}

// MARK: Protein

struct ProteinWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.protein", provider: SnapProvider()) { ProteinView(entry: $0) }
            .configurationDisplayName("Protein")
            .description("Protein left today against your target.")
            .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular])
    }
}

struct ProteinView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    private func part(_ d: Snapshot.Day) -> Double { d.pT > 0 ? min(Double(d.p) / Double(d.pT), 1) : 0 }
    private func words(_ d: Snapshot.Day) -> String {
        d.pT <= 0 ? "No target set" : d.p >= d.pT ? "Target reached" : "\(d.pT - d.p) g to go"
    }
    var body: some View {
        switch family {
        case .accessoryCircular:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                Gauge(value: part(d)) {
                    Text("P")
                } currentValueLabel: {
                    Text("\(d.p)").minimumScaleFactor(0.5)
                }
                .gaugeStyle(.accessoryCircularCapacity)
                .widgetURL(Brand.link("today"))
            } else {
                ZStack { AccessoryWidgetBackground(); Image(systemName: "circle.dashed") }
            }
        case .accessoryRectangular:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Protein \(d.p) of \(d.pT) g").font(.headline).widgetAccentable()
                    Text(words(d))
                    Gauge(value: part(d)) { EmptyView() }.gaugeStyle(.accessoryLinearCapacity)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .widgetURL(Brand.link("today"))
            } else {
                Text("Open Ember to bring this up to date.")
            }
        default:
            DayGate(entry: entry, title: "Protein") { _, d in
                VStack(alignment: .leading, spacing: 0) {
                    Cap("Protein")
                    HStack(spacing: 10) {
                        Ring(progress: part(d), width: 7).frame(width: 60, height: 60)
                        VStack(alignment: .leading, spacing: 1) {
                            HStack(alignment: .firstTextBaseline, spacing: 3) {
                                Big("\(d.p)", size: 24)
                                Sub("g")
                            }
                            Sub("of \(d.pT) g", lines: 1)
                        }
                    }
                    .padding(.top, 8)
                    Spacer(minLength: 0)
                    Text(words(d)).font(.system(size: 13, weight: .semibold)).foregroundStyle(Brand.ink).lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .widgetURL(Brand.link("today"))
            .emberGround()
        }
    }
}
