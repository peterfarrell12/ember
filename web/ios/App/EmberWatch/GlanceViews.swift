import SwiftUI
import WidgetKit

/// How each complication is drawn, for each shape the watch face offers. Compiled into the widget
/// extension, which shows them, and into the watch app, only so that a debug build in the simulator can
/// lay them out for a picture. Every view is drawn from a WGlance and nothing else.
enum GlanceFamily {
    case circular, corner, inline, rectangular
}

enum GlanceLook {
    static let ember = Color(red: 1.0, green: 0.478, blue: 0.290)
    static let good = Color(red: 0.435, green: 0.812, blue: 0.639)
    static let water = Color(red: 0.42, green: 0.74, blue: 0.95)
}

/// Shown by every complication while nobody is signed in to Ember on the iPhone.
struct GlanceOff: View {
    let family: GlanceFamily

    var body: some View {
        switch family {
        case .inline:
            Text("Open Ember on your iPhone")
        case .rectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("Ember").font(.headline).foregroundStyle(GlanceLook.ember)
                Text("Open Ember on your iPhone").font(.caption2).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "flame").font(.title3)
            }
        }
    }
}

/// The day's ring: calories left of Today's budget.
struct DayGlance: View {
    let g: WGlance
    let family: GlanceFamily

    private var progress: Double {
        g.target > 0 ? min(1, Double(g.eaten) / Double(g.target)) : 0
    }
    private var isOver: Bool { g.target > 0 && g.eaten > g.target }
    private var figure: Int { g.target > 0 ? (isOver ? g.over : g.left) : g.eaten }
    private var word: String { g.target > 0 ? (isOver ? "over" : "left") : "kcal" }
    private var line: String {
        g.target > 0
            ? "\(WGlance.whole(figure)) kcal \(word)"
            : "\(WGlance.whole(g.eaten)) kcal"
    }

    var body: some View {
        if !g.on {
            GlanceOff(family: family)
        } else {
            switch family {
            case .inline:
                Text(line).privacySensitive()
            case .rectangular:
                VStack(alignment: .leading, spacing: 2) {
                    Text("Calories").font(.caption2).foregroundStyle(GlanceLook.ember).widgetAccentable()
                    Text(line).font(.headline).lineLimit(1).minimumScaleFactor(0.7).privacySensitive()
                    ProgressView(value: progress).tint(GlanceLook.ember)
                    if g.target > 0 {
                        Text("\(WGlance.whole(g.eaten)) of \(WGlance.whole(g.target)) eaten")
                            .font(.caption2).foregroundStyle(.secondary).lineLimit(1).privacySensitive()
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            case .corner:
                Text(WGlance.short(figure)).font(.system(size: 20, weight: .semibold, design: .rounded))
                    .privacySensitive()
            case .circular:
                Gauge(value: progress) {
                    Text(word)
                } currentValueLabel: {
                    Text(WGlance.short(figure)).privacySensitive()
                }
                .gaugeStyle(.accessoryCircular)
                .tint(GlanceLook.ember)
            }
        }
    }

    /// What the corner's curved line shows beside the figure.
    var cornerLabel: String { g.on ? "kcal \(word)" : "Ember" }
    var cornerProgress: Double { g.on ? progress : 0 }
}

/// The streak, and whether today has kept it yet.
struct StreakGlance: View {
    let g: WGlance
    let family: GlanceFamily

    private var days: String { g.streak == 1 ? "1 day" : "\(g.streak) days" }

    var body: some View {
        if !g.on {
            GlanceOff(family: family)
        } else {
            switch family {
            case .inline:
                Text(g.kept || g.streak == 0 ? "Streak \(days)" : "Streak \(days), log today")
            case .rectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Text("Streak").font(.caption2).foregroundStyle(GlanceLook.ember).widgetAccentable()
                    Text(days).font(.headline)
                    Text(g.kept ? "Kept today" : "Log something today to keep it")
                        .font(.caption2).foregroundStyle(.secondary).lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            case .corner:
                Text("\(g.streak)").font(.system(size: 22, weight: .semibold, design: .rounded))
            case .circular:
                ZStack {
                    AccessoryWidgetBackground()
                    VStack(spacing: 0) {
                        Image(systemName: g.kept ? "flame.fill" : "flame")
                            .font(.caption).foregroundStyle(GlanceLook.ember).widgetAccentable()
                        Text("\(g.streak)").font(.system(size: 18, weight: .semibold, design: .rounded))
                            .minimumScaleFactor(0.6)
                    }
                }
            }
        }
    }

    var cornerLabel: String { !g.on ? "Ember" : g.kept ? "day streak" : "log today" }
}

/// Water against the day's target.
struct WaterGlance: View {
    let g: WGlance
    let family: GlanceFamily

    private var progress: Double {
        g.waterT > 0 ? min(1, Double(g.water) / Double(g.waterT)) : 0
    }

    var body: some View {
        if !g.on {
            GlanceOff(family: family)
        } else {
            switch family {
            case .inline:
                Text(
                    g.waterT > 0
                        ? "Water \(WGlance.whole(g.water)) of \(WGlance.whole(g.waterT)) ml"
                        : "Water \(WGlance.whole(g.water)) ml")
            case .rectangular:
                VStack(alignment: .leading, spacing: 2) {
                    Text("Water").font(.caption2).foregroundStyle(GlanceLook.water).widgetAccentable()
                    Text("\(WGlance.whole(g.water)) ml").font(.headline)
                    ProgressView(value: progress).tint(GlanceLook.water)
                    if g.waterT > 0 {
                        Text("of \(WGlance.whole(g.waterT)) ml").font(.caption2).foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            case .corner:
                Text(WGlance.litres(g.water)).font(.system(size: 20, weight: .semibold, design: .rounded))
            case .circular:
                Gauge(value: progress) {
                    Image(systemName: "drop.fill")
                } currentValueLabel: {
                    Text(WGlance.litres(g.water))
                }
                .gaugeStyle(.accessoryCircular)
                .tint(GlanceLook.water)
            }
        }
    }

    var cornerLabel: String { g.on ? "litres of water" : "Ember" }
    var cornerProgress: Double { g.on ? progress : 0 }
}

/// The fast's clock: it counts by itself, with no need to be drawn again.
struct FastGlance: View {
    let g: WGlance
    let family: GlanceFamily

    var body: some View {
        if !g.on {
            GlanceOff(family: family)
        } else if !g.fastOn {
            switch family {
            case .inline:
                Text("No fast running")
            case .rectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Text("Fasting").font(.caption2).foregroundStyle(GlanceLook.ember).widgetAccentable()
                    Text("No fast running").font(.headline).lineLimit(1).minimumScaleFactor(0.8)
                    Text("Start one in Ember").font(.caption2).foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            case .corner:
                Image(systemName: "timer").font(.title3)
            case .circular:
                ZStack {
                    AccessoryWidgetBackground()
                    VStack(spacing: 0) {
                        Image(systemName: "timer").font(.caption)
                        Text("Fast").font(.system(size: 12, weight: .semibold, design: .rounded))
                    }
                }
            }
        } else {
            switch family {
            case .inline:
                Text("Fasting ") + Text(g.fastFrom, style: .timer)
            case .rectangular:
                VStack(alignment: .leading, spacing: 2) {
                    Text("Fasting").font(.caption2).foregroundStyle(GlanceLook.ember).widgetAccentable()
                    Text(g.fastFrom, style: .timer).font(.headline).monospacedDigit()
                    ProgressView(timerInterval: g.fastFrom...g.fastTo, countsDown: false) {
                        EmptyView()
                    } currentValueLabel: {
                        EmptyView()
                    }
                    .tint(GlanceLook.ember)
                    Text("Goal \(g.fastGoal) h").font(.caption2).foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            case .corner:
                Text(g.fastFrom, style: .timer)
                    .font(.system(size: 16, weight: .semibold, design: .rounded)).monospacedDigit()
            case .circular:
                ProgressView(timerInterval: g.fastFrom...g.fastTo, countsDown: false) {
                    EmptyView()
                } currentValueLabel: {
                    Text(g.fastFrom, style: .timer)
                        .font(.system(size: 11, weight: .semibold, design: .rounded)).monospacedDigit()
                        .multilineTextAlignment(.center)
                }
                .progressViewStyle(.circular)
                .tint(GlanceLook.ember)
            }
        }
    }

    var cornerLabel: String { !g.on ? "Ember" : g.fastOn ? "fasting, goal \(g.fastGoal) h" : "no fast" }
}

/// Training: the session under way with the set in hand and the rest counting down, else the session to
/// start, else that nothing is planned. This is the one the Smart Stack brings up while a session runs.
struct TrainingGlance: View {
    let g: WGlance
    let family: GlanceFamily
    /// The moment this is drawn for: a rest already over is not shown.
    var now = Date()

    private var resting: Bool { g.restEnd > 0 && g.restDate > now }
    private var setLine: String { "Set \(g.set) of \(g.sets)" }
    private var count: String { g.planCount == 1 ? "1 exercise" : "\(g.planCount) exercises" }

    var body: some View {
        if !g.on {
            GlanceOff(family: family)
        } else if g.live {
            switch family {
            case .inline:
                Text(g.ex.isEmpty ? "\(g.name), every set done" : "\(g.ex), set \(g.set) of \(g.sets)")
            case .rectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Text(g.name).font(.caption2).foregroundStyle(GlanceLook.ember).lineLimit(1).widgetAccentable()
                    Text(g.ex.isEmpty ? "Every set done" : g.ex).font(.headline).lineLimit(1)
                        .minimumScaleFactor(0.75)
                    if resting {
                        (Text("Rest ") + Text(timerInterval: now...g.restDate, countsDown: true))
                            .font(.caption).monospacedDigit().foregroundStyle(GlanceLook.good)
                    } else if !g.ex.isEmpty {
                        Text(setLine).font(.caption)
                    }
                    Text("\(g.done) of \(g.all) sets done").font(.caption2).foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            case .corner:
                Text("\(g.done)/\(g.all)").font(.system(size: 18, weight: .semibold, design: .rounded))
            case .circular:
                Gauge(value: g.all > 0 ? Double(g.done) / Double(g.all) : 0) {
                    Text("sets")
                } currentValueLabel: {
                    Text("\(g.done)")
                }
                .gaugeStyle(.accessoryCircular)
                .tint(GlanceLook.ember)
            }
        } else {
            switch family {
            case .inline:
                Text(g.plan.isEmpty ? "Nothing planned" : "Next: \(g.plan)")
            case .rectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Text(g.plan.isEmpty ? "Training" : "Next session")
                        .font(.caption2).foregroundStyle(GlanceLook.ember).widgetAccentable()
                    Text(g.plan.isEmpty ? "Nothing planned" : g.plan).font(.headline).lineLimit(2)
                        .minimumScaleFactor(0.75)
                    Text(g.plan.isEmpty ? "Choose a programme in Ember" : count)
                        .font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            default:
                ZStack {
                    AccessoryWidgetBackground()
                    Image(systemName: "figure.strengthtraining.traditional").font(.title3)
                        .opacity(g.plan.isEmpty ? 0.5 : 1)
                }
            }
        }
    }

    var cornerLabel: String {
        !g.on ? "Ember" : g.live ? "sets done" : g.plan.isEmpty ? "nothing planned" : g.plan
    }
}
