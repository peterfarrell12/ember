import SwiftUI
import WidgetKit

// More for someone tracking their own day: Training, Weight trend, My coach, Next meal, Recovery and sleep,
// and their own Journey.

/// Shows the content when the person is signed in, or says why there is none.
struct SignedIn<Content: View>: View {
    let entry: EmberEntry
    let title: String
    @ViewBuilder var content: (Snapshot) -> Content
    var body: some View {
        if let why = quietReason(entry.snap) {
            Quiet(title: title, text: why)
        } else if let snap = entry.snap {
            content(snap)
        }
    }
}

/// A line of small figures as bars, for a fortnight of scores or hours. A missing day leaves a gap.
struct Spark: View {
    var values: [Double]  // below zero is a day with no figure
    var top: Double
    var body: some View {
        GeometryReader { g in
            HStack(alignment: .bottom, spacing: 3) {
                ForEach(Array(values.enumerated()), id: \.offset) { i, v in
                    RoundedRectangle(cornerRadius: 2)
                        .fill(i == values.count - 1 ? Brand.ember : Brand.ring)
                        .opacity(v < 0 ? 0 : 1)
                        .frame(height: max(3, g.size.height * CGFloat(min(max(v, 0) / max(top, 1), 1))))
                        .widgetAccentable()
                }
            }
            .frame(maxHeight: .infinity, alignment: .bottom)
        }
    }
}

/// A trend as a line, drawn to its own lowest and highest points.
struct TrendLine: View {
    var points: [Double]
    var body: some View {
        GeometryReader { g in
            let lo = points.min() ?? 0, hi = points.max() ?? 1
            let span = max(hi - lo, 0.2)
            let r: CGFloat = 4.5  // the end dot's radius: the line is inset by it so the dot stays inside
            let step = points.count > 1 ? (g.size.width - 2 * r) / CGFloat(points.count - 1) : 0
            let y: (Double) -> CGFloat = { g.size.height - r - CGFloat(($0 - lo) / span) * (g.size.height - 2 * r) }
            ZStack {
                Path { p in
                    for (i, v) in points.enumerated() {
                        let pt = CGPoint(x: r + CGFloat(i) * step, y: y(v))
                        if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
                    }
                }
                .stroke(Brand.ring, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                .widgetAccentable()
                if let last = points.last {
                    Circle().fill(Brand.ember).frame(width: 9, height: 9)
                        .position(x: r + CGFloat(points.count - 1) * step, y: y(last))
                        .widgetAccentable()
                }
            }
        }
    }
}

// MARK: Training

struct TrainingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.train", provider: SnapProvider()) { TrainingView(entry: $0) }
            .configurationDisplayName("Training")
            .description("Today's session and how the week is going.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

struct WeekDots: View {
    let day: Snapshot.Day
    let date: Date
    var body: some View {
        let todayIndex = (Calendar.current.component(.weekday, from: date) + 5) % 7
        HStack(spacing: 5) {
            ForEach(0..<7, id: \.self) { i in
                let v = i < day.week.count ? day.week[i] : 0
                RoundedRectangle(cornerRadius: 5, style: .continuous)
                    .fill(v == 2 ? Brand.ring : Brand.track)
                    .overlay(
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .stroke(v == 1 ? Brand.ring : .clear, lineWidth: 1.5)
                    )
                    .overlay(alignment: .bottom) {
                        if i == todayIndex { Circle().fill(Brand.ember).frame(width: 4, height: 4).offset(y: 7) }
                    }
                    .frame(width: 16, height: 16)
            }
        }
        .padding(.bottom, 6)
    }
}

struct TrainingView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry

    private func detail(_ s: Snapshot.Session, short: Bool = false) -> String {
        if s.done { return "Done today" }
        return [s.time, s.n > 0 ? "\(s.n) exercises" : "", s.min > 0 && !short ? "\(s.min) min" : ""]
            .filter { !$0.isEmpty }.joined(separator: " · ")
    }

    var body: some View {
        switch family {
        case .accessoryRectangular:
            if let d = entry.snap?.day(at: entry.date), entry.snap?.signedIn == true {
                VStack(alignment: .leading, spacing: 2) {
                    Text(d.session?.name ?? "No session today").font(.headline).widgetAccentable()
                    if let s = d.session { Text(detail(s, short: true)) }
                    if d.weekPlan > 0 { Text("\(d.weekDone) of \(d.weekPlan) this week") }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .widgetURL(Brand.link("train"))
            } else {
                Text("Open Ember to bring this up to date.")
            }
        default:
            DayGate(entry: entry, title: "Training") { _, d in
                VStack(alignment: .leading, spacing: 0) {
                    Cap("Training")
                    Text(d.session?.name ?? (d.weekPlan > 0 ? "Rest day" : "No plan yet"))
                        .font(Brand.display(19)).foregroundStyle(Brand.ink).lineLimit(2).minimumScaleFactor(0.8)
                        .padding(.top, 8)
                    if let s = d.session {
                        Sub(family == .systemSmall ? detail(s, short: true) : detail(s), lines: family == .systemSmall ? 1 : 2)
                    } else if d.weekPlan == 0 {
                        Sub("Choose a programme in Ember.")
                    }
                    Spacer(minLength: 4)
                    if d.week.count == 7 {
                        HStack(alignment: .bottom) {
                            WeekDots(day: d, date: entry.date)
                            if family == .systemMedium {
                                Spacer()
                                Sub("\(d.weekDone) of \(d.weekPlan) this week")
                            }
                        }
                        if family != .systemMedium, d.weekPlan > 0 { Sub("\(d.weekDone) of \(d.weekPlan) this week") }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .widgetURL(Brand.link("train"))
            .emberGround()
        }
    }
}

// MARK: Weight trend

struct WeightWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.weight", provider: SnapProvider()) { WeightView(entry: $0) }
            .configurationDisplayName("Weight trend")
            .description("Your trend line and last weigh-in. Hidden while the phone is locked.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct WeightView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        SignedIn(entry: entry, title: "Weight") { snap in
            if let w = snap.weight {
                VStack(alignment: .leading, spacing: 0) {
                    Cap("Weight")
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Big(String(format: "%.1f", w.kg), size: 28)
                        Sub("kg")
                        if family == .systemMedium, let p = w.pace, abs(p) >= 0.05 {
                            Spacer()
                            Sub("\(p < 0 ? "Down" : "Up") \(String(format: "%.1f", abs(p))) kg a week")
                        }
                    }
                    .padding(.top, 6)
                    Sub(w.d == EmberStore.dayKey(entry.date) ? "Weighed in today" : "Last weigh-in \(weekdayName(w.d, now: entry.date))")
                    if w.pts.count > 1 {
                        TrendLine(points: w.pts).padding(.top, 8)
                    } else {
                        Spacer(minLength: 0)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .privacySensitive()
            } else {
                Quiet(title: "Weight", text: "No weigh-ins yet. Tap to add one.")
            }
        }
        .widgetURL(Brand.link("weight"))
        .emberGround()
    }
}

// MARK: My coach

struct MyCoachWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.coach", provider: SnapProvider()) { MyCoachView(entry: $0) }
            .configurationDisplayName("My coach")
            .description("New messages from your coach, your next check-in and call. Never the words of a message.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct MyCoachView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry

    private func initials(_ name: String) -> String {
        name.split(separator: " ").prefix(2).compactMap { $0.first }.map { String($0).uppercased() }.joined()
    }

    var body: some View {
        SignedIn(entry: entry, title: "My coach") { snap in
            if let c = snap.coach {
                let upcoming = c.call > entry.date.timeIntervalSince1970 * 1000
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 10) {
                        Text(initials(c.name)).font(.system(size: 14, weight: .bold)).foregroundStyle(Brand.ink)
                            .frame(width: 40, height: 40).background(Circle().fill(Brand.chip))
                        VStack(alignment: .leading, spacing: 1) {
                            Cap("My coach")
                            Text(c.name).font(.system(size: 15, weight: .bold)).foregroundStyle(Brand.ink)
                                .lineLimit(family == .systemSmall ? 2 : 1).minimumScaleFactor(0.8)
                        }
                        Spacer(minLength: 0)
                        if c.unread > 0, family == .systemMedium {
                            Text("\(c.unread) new").font(.system(size: 12, weight: .semibold))
                                .padding(.horizontal, 12).padding(.vertical, 7)
                                .foregroundStyle(Brand.onEmber).background(Capsule().fill(Brand.ember))
                        }
                    }
                    Spacer(minLength: 6)
                    if family == .systemMedium {
                        HStack {
                            if !c.ckDue.isEmpty { Sub("Check-in due \(weekdayName(c.ckDue, now: entry.date))") }
                            Spacer()
                            if upcoming { Sub("Call \(weekdayName(EmberStore.dayKey(Date(timeIntervalSince1970: c.call / 1000)), now: entry.date)) \(clock(c.call))") }
                        }
                        if let p = c.pkg {
                            Sub("\(p.title) · day \(p.day) of \(p.len)\(p.step.isEmpty ? "" : " · today: \(p.step)")")
                                .padding(.top, 5)
                        }
                    } else {
                        if c.unread > 0 {
                            HStack(spacing: 6) { Dot(); Sub("\(c.unread) new message\(c.unread == 1 ? "" : "s")") }
                        } else if !c.ckDue.isEmpty {
                            Sub("Check-in due \(weekdayName(c.ckDue, now: entry.date))")
                        } else {
                            Sub("Nothing new")
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Quiet(title: "My coach", text: "This shows once you are working with a coach in Ember.")
            }
        }
        .widgetURL(Brand.link("coach"))
        .emberGround()
    }
}

// MARK: Next meal

struct NextMealWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.meal", provider: SnapProvider()) { NextMealView(entry: $0) }
            .configurationDisplayName("Next meal")
            .description("The next meal on your coach's meal plan: a plan to follow if it suits.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct NextMealView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry
    var body: some View {
        SignedIn(entry: entry, title: "Next meal") { snap in
            // the plan is for the day it was read on: after midnight the app has to say what comes next
            if let m = snap.meal, snap.day(at: entry.date)?.d == snap.days?.first?.d {
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        Cap(m.slot.isEmpty ? "Next meal" : m.slot)
                        Spacer()
                        if m.est { Mark(text: "Estimate") }
                    }
                    Text(m.name).font(Brand.display(family == .systemMedium ? 20 : 17)).foregroundStyle(Brand.ink)
                        .lineLimit(2).minimumScaleFactor(0.8).padding(.top, 8)
                    Sub("\(fmt(m.kcal)) kcal · \(m.p) g protein")
                    Spacer(minLength: 4)
                    Sub(family == .systemMedium
                        ? "From \(m.plan). A plan to follow if it suits the day."
                        : (m.left > 1 ? "\(m.left) meals left today" : "Last one for today"))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Quiet(title: "Next meal", text: "Nothing left on a meal plan today.")
            }
        }
        .widgetURL(Brand.link("meal"))
        .emberGround()
    }
}

// MARK: Recovery and sleep

struct RecoveryWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.recovery", provider: SnapProvider()) { RecoveryView(entry: $0) }
            .configurationDisplayName("Recovery and sleep")
            .description("Your recovery, last night's sleep, HRV and resting heart rate, from WHOOP or Apple Health.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

struct RecoveryView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry

    private func source(_ r: Snapshot.Rec) -> String {
        let night = r.d == EmberStore.dayKey(entry.date) ? "Last night" : "The night before last"
        return r.src == "whoop" ? "\(night) · from WHOOP" : r.src == "health" ? "\(night) · from Apple Health" : night
    }
    /// The figure the ring shows: the recovery score, or sleep against the eight hours most adults need.
    private func lead(_ r: Snapshot.Rec) -> (p: Double, big: String, unit: String, title: String) {
        if r.score >= 0 { return (Double(r.score) / 100, "\(r.score)", "%", "Recovery") }
        let need = r.need > 0 ? r.need : 8
        if r.sleep >= 0 {
            let m = Int((r.sleep * 60).rounded())
            return (r.sleep / need, "\(m / 60):\(String(format: "%02d", m % 60))", "h", "Sleep")
        }
        return (0, r.hrv >= 0 ? "\(r.hrv)" : "\(r.rhr)", r.hrv >= 0 ? "ms" : "bpm", r.hrv >= 0 ? "HRV" : "Resting")
    }

    var body: some View {
        let rec = entry.snap?.signedIn == true ? entry.snap?.rec : nil
        switch family {
        case .accessoryCircular:
            if let r = rec {
                Gauge(value: min(max(lead(r).p, 0), 1)) {
                    Text(lead(r).title.prefix(3))
                } currentValueLabel: {
                    Text(lead(r).big).minimumScaleFactor(0.5)
                }
                .gaugeStyle(.accessoryCircularCapacity)
                .privacySensitive()
                .widgetURL(Brand.link("recovery"))
            } else {
                ZStack { AccessoryWidgetBackground(); Image(systemName: "bed.double") }
            }
        case .accessoryRectangular:
            if let r = rec {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(lead(r).title) \(lead(r).big)\(lead(r).unit == "%" ? "%" : " " + lead(r).unit)")
                        .font(.headline).widgetAccentable()
                    if r.sleep >= 0, r.score >= 0 { Text("Sleep \(hoursMinutes(r.sleep))") }
                    if r.hrv >= 0 { Text("HRV \(r.hrv) ms" + (r.rhr >= 0 ? " · RHR \(r.rhr)" : "")) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .privacySensitive()
                .widgetURL(Brand.link("recovery"))
            } else {
                Text("Connect a watch or band in Ember.")
            }
        default:
            SignedIn(entry: entry, title: "Recovery") { _ in
                if let r = rec {
                    if family == .systemMedium { medium(r) } else { small(r) }
                } else {
                    Quiet(
                        title: "Recovery",
                        text: "Connect Apple Health or WHOOP in Ember, under Connections, and last night shows here.")
                }
            }
            .widgetURL(Brand.link("recovery"))
            .emberGround()
        }
    }

    private func small(_ r: Snapshot.Rec) -> some View {
        let l = lead(r)
        return VStack(alignment: .leading, spacing: 0) {
            Cap(l.title)
            HStack(spacing: 10) {
                Ring(progress: l.p, width: 7).frame(width: 60, height: 60)
                VStack(alignment: .leading, spacing: 1) {
                    HStack(alignment: .firstTextBaseline, spacing: 2) {
                        Big(l.big, size: 24)
                        Sub(l.unit)
                    }
                }
            }
            .padding(.top, 8)
            Spacer(minLength: 0)
            if r.score >= 0, r.sleep >= 0 {
                Sub("Sleep \(hoursMinutes(r.sleep))")
            } else if r.hrv >= 0 {
                Sub("HRV \(r.hrv) ms")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .privacySensitive()
    }

    private func medium(_ r: Snapshot.Rec) -> some View {
        let l = lead(r)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 14) {
                Ring(progress: l.p).frame(width: 84, height: 84)
                VStack(alignment: .leading, spacing: 4) {
                    Cap(l.title)
                    HStack(alignment: .firstTextBaseline, spacing: 3) {
                        Big(l.big)
                        Sub(l.unit)
                    }
                    if r.sleep >= 0, r.score >= 0 { Pair(name: "Sleep", value: hoursMinutes(r.sleep)) }
                    if r.hrv >= 0 { Pair(name: "HRV", value: "\(r.hrv) ms") }
                    if r.rhr >= 0 { Pair(name: "Resting heart rate", value: "\(r.rhr)") }
                    if r.hrv < 0, r.steps >= 0 { Pair(name: "Steps today", value: fmt(r.steps)) }
                }
            }
            Spacer(minLength: 6)
            Sub(source(r))
        }
        .privacySensitive()
    }
}

// MARK: Journey

struct JourneyWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ie.ember.journey", provider: SnapProvider()) { JourneyView(entry: $0) }
            .configurationDisplayName("Journey")
            .description("How far you have come on your group's journey. Your own progress only.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

struct JourneyView: View {
    @Environment(\.widgetFamily) var family
    let entry: EmberEntry

    private func head(_ j: Snapshot.Journey) -> String {
        j.state == "soon" ? "Journey · starts soon" : j.state == "over" ? "Journey · finished" : "Journey · day \(j.day) of \(j.len)"
    }
    private func nextWords(_ j: Snapshot.Journey) -> String {
        if j.km >= j.finish { return "You have reached the finish." }
        return j.next.isEmpty ? "\(fmt(j.finish - j.km)) km to the finish" : "Next: \(j.next), \(fmt(j.nextKm)) km on"
    }

    var body: some View {
        let journey = entry.snap?.signedIn == true ? entry.snap?.journey : nil
        switch family {
        case .accessoryRectangular:
            if let j = journey {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(fmt(j.km)) km of \(fmt(j.finish))").font(.headline).widgetAccentable()
                    Gauge(value: min(Double(j.km) / Double(max(j.finish, 1)), 1)) { EmptyView() }
                        .gaugeStyle(.accessoryLinearCapacity)
                    Text(nextWords(j)).lineLimit(1)
                }
                .widgetURL(Brand.link("journey"))
            } else {
                Text("No journey under way.")
            }
        default:
            SignedIn(entry: entry, title: "Journey") { _ in
                if let j = journey {
                    VStack(alignment: .leading, spacing: 0) {
                        Cap(family == .systemMedium ? head(j) : "Journey")
                        HStack(alignment: .firstTextBaseline, spacing: 5) {
                            Big(fmt(j.km), size: family == .systemMedium ? 30 : 28)
                            Sub("km of \(fmt(j.finish))")
                        }
                        .padding(.top, 6)
                        Bar(value: Double(j.km), total: Double(j.finish), height: 7).padding(.top, 8)
                        Spacer(minLength: 4)
                        if family == .systemMedium {
                            HStack {
                                Sub(nextWords(j))
                                Spacer()
                                if !j.way.isEmpty { Sub("Today: \(j.way.lowercased())") }
                            }
                        } else {
                            Sub(nextWords(j))
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    Quiet(title: "Journey", text: "When your coach's group sets off on a journey, your own progress shows here.")
                }
            }
            .widgetURL(Brand.link("journey"))
            .emberGround()
        }
    }
}
