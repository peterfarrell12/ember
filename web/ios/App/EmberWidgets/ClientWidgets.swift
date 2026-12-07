import AppIntents
import SwiftUI
import WidgetKit

// Widgets for someone tracking their own day: Today, To do today, Quick log, Streak, Fasting, Water.

private func left(_ d: Snapshot.Day) -> (figure: String, words: String) {
    let n = d.target - d.eaten
    return n >= 0 ? (fmt(n), "kcal left") : (fmt(-n), "kcal over")
}
private func ringOf(_ d: Snapshot.Day) -> Double { d.target > 0 ? Double(d.eaten) / Double(d.target) : 0 }

/// Shows the content for the entry's day, or says why there is none.
struct DayGate<Content: View>: View {
    let entry: EmberEntry
    let title: String
    @ViewBuilder var content: (Snapshot, Snapshot.Day) -> Content
    var body: some View {
        if let why = quietReason(entry.snap) {
            Quiet(title: title, text: why)
        } else if let snap = entry.snap, let day = snap.day(at: entry.date) {
            content(snap, day)
        } else {
            Quiet(title: title, text: staleWords)
        }
    }
}

// MARK: Today

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.today", provider: SnapProvider()) { TodayView(entry: $0) }
            .configurationDisplayName("Today")
            .description("Calories left, macros, your streak and what is on today.")
            .supportedFamilies([
                .systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline,
            ])
    }
}

struct StreakLine: View {
    let day: Snapshot.Day
    var body: some View {
        HStack(spacing: 6) {
            Dot()
            (Text("\(day.streak)").fontWeight(.bold).foregroundColor(Brand.ink)
                + Text(day.streak == 1 ? " day streak" : " day streak").foregroundColor(Brand.sub))
                .font(.system(size: 12))
        }
    }
}

struct MacroRows: View {
    let day: Snapshot.Day
    var body: some View {
        Grid(alignment: .leading, horizontalSpacing: 8, verticalSpacing: 5) {
            row("Protein", day.p, day.pT)
            row("Carbs", day.c, day.cT)
            row("Fat", day.f, day.fT)
        }
    }
    @ViewBuilder private func row(_ name: String, _ v: Int, _ t: Int) -> some View {
        GridRow {
            Text(name).font(.system(size: 12)).foregroundStyle(Brand.ink)
            Bar(value: Double(v), total: Double(t))
            Text("\(v) / \(t) g").font(.system(size: 12)).monospacedDigit().foregroundStyle(Brand.sub)
                .gridColumnAlignment(.trailing)
        }
    }
}

struct TodoList: View {
    let day: Snapshot.Day
    var limit: Int
    /// When set, each row may grow up to this height, so a short list spreads over a tall widget.
    var rowMax: CGFloat? = nil
    var body: some View {
        VStack(alignment: .leading, spacing: rowMax == nil ? 7 : 0) {
            ForEach(Array(day.todo.prefix(limit))) { t in
                if let rowMax {
                    TodoRow(todo: t).frame(minHeight: 25, maxHeight: rowMax)
                } else {
                    TodoRow(todo: t)
                }
            }
        }
    }
}

struct TodoRow: View {
    let todo: Snapshot.Todo
    var body: some View {
        switch todo.k {
        case "tick":
            Button(intent: TickHabitIntent(id: todo.id)) { label }.buttonStyle(.plain)
        case "amt":
            Button(intent: AddAmountIntent(id: todo.id)) { label }.buttonStyle(.plain)
        default:
            Link(destination: Brand.link("todo")) { label }
        }
    }
    private var label: some View {
        HStack(spacing: 8) {
            ZStack {
                Circle().stroke(todo.done ? Brand.ring : Brand.sub, lineWidth: 1.6)
                if todo.done {
                    Circle().fill(Brand.ring).widgetAccentable()
                    Image(systemName: "checkmark").font(.system(size: 9, weight: .heavy)).foregroundStyle(Brand.ground)
                }
            }
            .frame(width: 18, height: 18)
            Text(todo.t)
                .font(.system(size: 13))
                .strikethrough(todo.done)
                .foregroundStyle(todo.done ? Brand.sub : Brand.ink)
                .lineLimit(1)
            Spacer(minLength: 4)
            if todo.k == "amt", let v = todo.v, let of = todo.of {
                Text("\(trim(v)) of \(trim(of))").font(.system(size: 11)).monospacedDigit().foregroundStyle(Brand.sub)
            }
        }
        .contentShape(Rectangle())
    }
    private func trim(_ x: Double) -> String { x == x.rounded() ? String(Int(x)) : String(format: "%.1f", x) }
}

struct TodayView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry

    var body: some View {
        switch family {
        case .accessoryCircular:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                Gauge(value: min(ringOf(d), 1)) {
                    Text("kcal")
                } currentValueLabel: {
                    Text(left(d).figure).minimumScaleFactor(0.5)
                }
                .gaugeStyle(.accessoryCircularCapacity)
                .widgetURL(Brand.link("today"))
            } else {
                ZStack { AccessoryWidgetBackground(); Image(systemName: "circle.dashed") }
            }
        case .accessoryInline:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                Text("\(left(d).figure) \(left(d).words) · \(d.streak) day streak")
            } else {
                Text("Open Ember")
            }
        case .accessoryRectangular:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(left(d).figure) \(left(d).words)").font(.headline).widgetAccentable()
                    Text("Protein \(d.p) of \(d.pT) g")
                    Text(d.todoAll > 0 ? "To do today \(d.todoDone) of \(d.todoAll)" : "\(d.streak) day streak")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .widgetURL(Brand.link("today"))
            } else {
                Text("Open Ember to bring this up to date.")
            }
        default:
            DayGate(entry: entry, title: "Today") { _, d in
                switch family {
                case .systemMedium: medium(d)
                case .systemLarge: large(d)
                default: small(d)
                }
            }
            .widgetURL(Brand.link("today"))
            .emberGround()
        }
    }

    private func small(_ d: Snapshot.Day) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Cap("Today")
            HStack(spacing: 10) {
                Ring(progress: ringOf(d), width: 7).frame(width: 60, height: 60)
                VStack(alignment: .leading, spacing: 1) {
                    Big(left(d).figure, size: 24)
                    Sub(left(d).words)
                }
            }
            .padding(.top, 8)
            Spacer(minLength: 0)
            StreakLine(day: d)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func medium(_ d: Snapshot.Day) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 14) {
                Ring(progress: ringOf(d)).frame(width: 84, height: 84)
                VStack(alignment: .leading, spacing: 4) {
                    Cap("Today")
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Big(left(d).figure)
                        Sub(left(d).words)
                    }
                    MacroRows(day: d)
                }
            }
            Spacer(minLength: 6)
            HStack {
                StreakLine(day: d)
                Spacer()
                Sub("Water \(fmt(d.water)) / \(fmt(d.waterT)) ml")
            }
        }
    }

    private func large(_ d: Snapshot.Day) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                Ring(progress: ringOf(d), width: 8).frame(width: 70, height: 70)
                VStack(alignment: .leading, spacing: 2) {
                    Cap("Today")
                    Big(left(d).figure)
                    Sub("\(left(d).words) · \(d.p) g protein")
                }
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: 2) {
                    Big("\(d.streak)", size: 22)
                    Sub("day streak")
                }
            }
            if d.todoAll > 0 {
                Cap("To do today · \(d.todoDone) of \(d.todoAll)").padding(.top, 14)
                TodoList(day: d, limit: 7, rowMax: 30).padding(.top, 6)
                if d.todo.count <= 5 {
                    Spacer(minLength: 10)
                    MacroRows(day: d)
                }
            } else {
                MacroRows(day: d).padding(.top, 16)
                Sub("Water \(fmt(d.water)) / \(fmt(d.waterT)) ml").padding(.top, 10)
                Spacer(minLength: 0)
                StreakLine(day: d)
            }
            Spacer(minLength: 10)
            HStack(spacing: 8) {
                Link(destination: Brand.link("search")) { Chip(text: "Search") }
                Link(destination: Brand.link("scan")) { Chip(text: "Scan") }
                Button(intent: AddWaterIntent(ml: 250)) { Chip(text: "+ Water") }.buttonStyle(.plain)
                Link(destination: Brand.link("talk")) { Chip(text: "Say it", strong: true) }
            }
        }
    }
}

// MARK: To do today

struct TodoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.todo", provider: SnapProvider()) { TodoView(entry: $0) }
            .configurationDisplayName("To do today")
            .description("Your habits and what your coach has set for today. Tick a habit here.")
            .supportedFamilies([.systemMedium, .systemLarge])
    }
}

struct TodoView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        DayGate(entry: entry, title: "To do today") { _, d in
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Cap("To do today")
                    Spacer()
                    if d.todoAll > 0 { Sub("\(d.todoDone) of \(d.todoAll)") }
                }
                if family == .systemLarge, d.todoAll > 0 {
                    Bar(value: Double(d.todoDone), total: Double(d.todoAll)).padding(.top, 8)
                }
                if d.todo.isEmpty {
                    Text("Nothing set for today. Add a habit in Ember.")
                        .font(.system(size: 13)).foregroundStyle(Brand.ink).padding(.top, 8)
                } else if family == .systemLarge {
                    TodoList(day: d, limit: 8, rowMax: 46).padding(.top, 6)
                } else {
                    TodoList(day: d, limit: 4).padding(.top, 9)
                }
                Spacer(minLength: 0)
                if family == .systemLarge {
                    Sub("A tick here joins your diary when you next open Ember.")
                }
            }
        }
        .widgetURL(Brand.link("todo"))
        .emberGround()
    }
}

// MARK: Quick log

struct QuickLogWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.log", provider: SnapProvider()) { QuickLogView(entry: $0) }
            .configurationDisplayName("Quick log")
            .description("Open Ember straight into search, the barcode scanner, talking or a photo.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}

struct QuickLogView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "barcode.viewfinder").font(.title2)
            }
            .widgetURL(Brand.link("scan"))
        case .systemMedium:
            VStack(alignment: .leading, spacing: 10) {
                Cap("Log food")
                HStack(spacing: 8) {
                    tile("magnifyingglass", "Search", "search")
                    tile("barcode.viewfinder", "Scan", "scan")
                    tile("mic.fill", "Talk", "talk", strong: true)
                    tile("camera", "Photo", "photo")
                }
            }
            .emberGround()
        default:
            // a small widget is one button: it opens the scanner, the quickest way in
            VStack(alignment: .leading, spacing: 0) {
                Cap("Log food")
                Spacer(minLength: 0)
                Image(systemName: "barcode.viewfinder").font(.system(size: 34, weight: .medium))
                    .foregroundStyle(Brand.ring).widgetAccentable()
                Spacer(minLength: 0)
                Text("Scan a barcode").font(.system(size: 14, weight: .semibold)).foregroundStyle(Brand.ink)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .widgetURL(Brand.link("scan"))
            .emberGround()
        }
    }
    private func tile(_ icon: String, _ name: String, _ to: String, strong: Bool = false) -> some View {
        Link(destination: Brand.link(to)) {
            VStack(spacing: 8) {
                Image(systemName: icon).font(.system(size: 20, weight: .medium))
                Text(name).font(.system(size: 12, weight: .semibold))
            }
            .foregroundStyle(strong ? Brand.onEmber : Brand.ink)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(strong ? Brand.ember : Brand.chip))
        }
    }
}

// MARK: Streak

struct StreakWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.streak", provider: SnapProvider()) { StreakView(entry: $0) }
            .configurationDisplayName("Streak")
            .description("Your days in a row, and a nudge in the evening if today is not logged yet.")
            .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryInline])
    }
}

struct StreakView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry

    /// What to say under the number. Says what to do, never what was lost.
    private func words(_ d: Snapshot.Day) -> String {
        if d.brk { return "On a break. Your streak is held." }
        if d.streakDone { return "Today is logged." }
        if d.streak == 0 { return "Log one thing to start a new run." }
        let evening = Calendar.current.component(.hour, from: entry.date) >= 18
        if evening { return "Log one thing to keep it." }
        return d.freezes > 0 ? "Nothing logged yet today." : "Nothing logged yet today."
    }

    var body: some View {
        switch family {
        case .accessoryCircular:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                ZStack {
                    AccessoryWidgetBackground()
                    VStack(spacing: -2) {
                        Text("\(d.streak)").font(.system(size: 20, weight: .bold)).widgetAccentable()
                        Text(d.streak == 1 ? "day" : "days").font(.system(size: 9, weight: .semibold))
                    }
                }
                .widgetURL(Brand.link("today"))
            } else {
                ZStack { AccessoryWidgetBackground(); Image(systemName: "circle.dashed") }
            }
        case .accessoryInline:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                Text(d.streakDone ? "\(d.streak) day streak" : "\(d.streak) day streak · log today")
            } else {
                Text("Open Ember")
            }
        default:
            DayGate(entry: entry, title: "Streak") { _, d in
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        Cap("Streak")
                        Spacer()
                        if d.freezes > 0 { Sub("\(d.freezes) freeze\(d.freezes == 1 ? "" : "s")") }
                    }
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Big("\(d.streak)", size: 44)
                        Sub(d.streak == 1 ? "day" : "days")
                    }
                    .padding(.top, 6)
                    Spacer(minLength: 0)
                    HStack(alignment: .top, spacing: 6) {
                        if !d.streakDone && !d.brk { Dot().padding(.top, 4) }
                        Text(words(d)).font(.system(size: 12)).foregroundStyle(Brand.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .widgetURL(Brand.link(entry.snap?.day(at: entry.date)?.streakDone == false ? "search" : "today"))
            .emberGround()
        }
    }
}

// MARK: Fasting

struct FastingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.fast", provider: SnapProvider()) { FastingView(entry: $0) }
            .configurationDisplayName("Fasting")
            .description("A running clock for your fast. Start and end it here.")
            .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular])
    }
}

struct FastingView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry

    var body: some View {
        let f = entry.snap?.signedIn == true ? entry.snap?.fast : nil
        let start = f.map { Date(timeIntervalSince1970: $0.start / 1000) }
        let goal = f.map { Date(timeIntervalSince1970: $0.start / 1000 + Double($0.goal) * 3600) }
        let running = (f?.start ?? 0) > 0
        switch family {
        case .accessoryCircular:
            if running, let start, let goal {
                ProgressView(timerInterval: start...max(goal, start.addingTimeInterval(1)), countsDown: false) {
                    Text("Fast")
                } currentValueLabel: {
                    Text(start, style: .timer).minimumScaleFactor(0.5)
                }
                .progressViewStyle(.circular)
                .widgetURL(Brand.link("fast"))
            } else {
                ZStack { AccessoryWidgetBackground(); Image(systemName: "timer") }
                    .widgetURL(Brand.link("fast"))
            }
        case .accessoryRectangular:
            if running, let start, let goal, let f {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Fasting").font(.headline).widgetAccentable()
                    Text(start, style: .timer)
                    Text(entry.date >= goal ? "Goal reached" : "\(f.goal) hours at \(clock(goal.timeIntervalSince1970 * 1000))")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .widgetURL(Brand.link("fast"))
            } else {
                Text(f == nil ? "Fasting is off in Ember." : "No fast running.")
            }
        default:
            Group {
                if let why = quietReason(entry.snap) {
                    Quiet(title: "Fasting", text: why)
                } else if let f, let start, let goal {
                    VStack(alignment: .leading, spacing: 0) {
                        Cap("Fasting")
                        if running {
                            Text(start, style: .timer)
                                .font(Brand.display(28)).monospacedDigit().foregroundStyle(Brand.ink)
                                .lineLimit(1).minimumScaleFactor(0.6).padding(.top, 8)
                            Sub(entry.date >= goal
                                ? "Goal reached. End it when you eat."
                                : "of \(f.goal) h · until \(clock(goal.timeIntervalSince1970 * 1000))",
                                lines: entry.date >= goal ? 2 : 1)
                            Spacer(minLength: 4)
                            ProgressView(timerInterval: start...max(goal, start.addingTimeInterval(1)), countsDown: false) {
                                EmptyView()
                            } currentValueLabel: {
                                EmptyView()
                            }
                            .tint(Brand.ring)
                        } else {
                            Big("\(f.goal):\(24 - f.goal)").padding(.top, 8)
                            Sub("Start when you finish eating.")
                            Spacer(minLength: 4)
                        }
                        Button(intent: ToggleFastIntent()) {
                            Chip(text: running ? "End fast" : "Start fast", strong: !running)
                        }
                        .buttonStyle(.plain)
                        .padding(.top, 8)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    Quiet(title: "Fasting", text: "The fasting timer is off. Switch it on in Ember, under Today.")
                }
            }
            .widgetURL(Brand.link("fast"))
            .emberGround()
        }
    }
}

// MARK: Water

struct WaterWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.water", provider: SnapProvider()) { WaterView(entry: $0) }
            .configurationDisplayName("Water")
            .description("Today's water against your target. Add a glass here.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}

struct WaterView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        switch family {
        case .accessoryCircular:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                Gauge(value: d.waterT > 0 ? min(Double(d.water) / Double(d.waterT), 1) : 0) {
                    Image(systemName: "drop.fill")
                } currentValueLabel: {
                    Text(String(format: "%.1f", Double(d.water) / 1000)).minimumScaleFactor(0.5)
                }
                .gaugeStyle(.accessoryCircularCapacity)
                .widgetURL(Brand.link("water"))
            } else {
                ZStack { AccessoryWidgetBackground(); Image(systemName: "drop") }
            }
        case .systemMedium:
            DayGate(entry: entry, title: "Water") { _, d in
                HStack(spacing: 14) {
                    VStack(alignment: .leading, spacing: 0) {
                        Cap("Water")
                        HStack(alignment: .firstTextBaseline, spacing: 4) {
                            Big(fmt(d.water), size: 30)
                            Sub("ml")
                        }
                        .padding(.top, 8)
                        Sub(d.water >= d.waterT ? "Target reached" : "\(fmt(d.waterT - d.water)) ml to go", lines: 1)
                        Spacer(minLength: 4)
                        Bar(value: Double(d.water), total: Double(d.waterT))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    VStack(spacing: 7) {
                        Button(intent: AddWaterIntent(ml: 250)) { Chip(text: "+ 250 ml") }.buttonStyle(.plain)
                        Button(intent: AddWaterIntent(ml: 500)) { Chip(text: "+ 500 ml") }.buttonStyle(.plain)
                        if EmberStore.waterTapped() > 0 {
                            Button(intent: UndoWaterIntent()) { Chip(text: "Undo") }.buttonStyle(.plain)
                        }
                    }
                    .frame(width: 118)
                }
            }
            .widgetURL(Brand.link("water"))
            .emberGround()
        default:
            DayGate(entry: entry, title: "Water") { _, d in
                VStack(alignment: .leading, spacing: 0) {
                    Cap("Water")
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Big(fmt(d.water), size: 28)
                        Sub("ml")
                    }
                    .padding(.top, 8)
                    Sub(d.water >= d.waterT ? "Target reached" : "\(fmt(d.waterT - d.water)) ml to go")
                    Spacer(minLength: 4)
                    Bar(value: Double(d.water), total: Double(d.waterT))
                    Button(intent: AddWaterIntent(ml: 250)) { Chip(text: "+ 250 ml") }
                        .buttonStyle(.plain)
                        .padding(.top, 8)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .widgetURL(Brand.link("water"))
            .emberGround()
        }
    }
}
