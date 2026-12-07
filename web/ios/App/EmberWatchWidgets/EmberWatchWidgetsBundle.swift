import SwiftUI
import WidgetKit

/// Ember on the watch face (round 3 of the Apple Watch plan): five complications, which are also what the
/// Smart Stack shows. They read the glance the watch app keeps in the app group (WGlance) and never talk
/// to the iPhone or to Ember's server. Training leads, so it is the first offered and the one the Smart
/// Stack brings to the top while a session is under way.
@main
struct EmberWatchWidgetsBundle: WidgetBundle {
    var body: some Widget {
        TrainingComplication()
        DayComplication()
        StreakComplication()
        WaterComplication()
        FastComplication()
    }
}

struct GlanceEntry: TimelineEntry {
    let date: Date
    let glance: WGlance
    let relevance: TimelineEntryRelevance?
}

/// One provider for all five. Nothing is fetched: the watch app redraws the complications when the glance
/// changes, so a timeline only has to say what is already known to come (a rest ending, midnight).
struct GlanceProvider: TimelineProvider {
    enum Kind {
        case training, day, streak, water, fast
    }
    let kind: Kind

    func placeholder(in context: Context) -> GlanceEntry {
        GlanceEntry(date: Date(), glance: Self.example, relevance: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (GlanceEntry) -> Void) {
        // in the gallery, where a complication is chosen, show what it looks like in use
        let g = context.isPreview ? Self.example : WGlanceBox.read()
        completion(entry(g, at: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<GlanceEntry>) -> Void) {
        let g = WGlanceBox.read()
        let now = Date()
        var entries = [entry(g, at: now)]
        if kind == .training, g.live, g.restEnd > 0, g.restDate > now {
            entries.append(entry(g, at: g.restDate))
        }
        let midnight = Calendar.current.startOfDay(for: now.addingTimeInterval(86400))
        entries.append(entry(g, at: midnight))
        completion(Timeline(entries: entries, policy: .after(midnight.addingTimeInterval(60))))
    }

    private func entry(_ glance: WGlance, at date: Date) -> GlanceEntry {
        let g = glance.at(date)
        return GlanceEntry(date: date, glance: g, relevance: relevance(g))
    }

    /// What the Smart Stack goes by: a session under way comes to the top, a fast that is running and a
    /// session waiting to be started sit above the rest, and nothing else asks for attention.
    private func relevance(_ g: WGlance) -> TimelineEntryRelevance? {
        guard g.on else { return TimelineEntryRelevance(score: 0) }
        switch kind {
        case .training:
            return TimelineEntryRelevance(score: g.live ? 100 : g.plan.isEmpty ? 0 : 10)
        case .fast:
            return TimelineEntryRelevance(score: g.fastOn ? 20 : 0)
        default:
            return TimelineEntryRelevance(score: 1)
        }
    }

    /// What the complication gallery shows before anything real is known. Named Sample, as everywhere.
    static var example: WGlance {
        var g = WGlance()
        g.on = true
        g.d = WGlance.dayKey()
        g.eaten = 1160
        g.target = 2400
        g.streak = 12
        g.kept = true
        g.water = 750
        g.waterT = 2000
        g.fastOn = true
        g.fastStart = (Date().timeIntervalSince1970 - 3.2 * 3600) * 1000
        g.fastGoal = 16
        g.plan = "Sample: Upper body"
        g.planCount = 3
        return g
    }
}

private func family(_ f: WidgetFamily) -> GlanceFamily {
    switch f {
    case .accessoryInline: return .inline
    case .accessoryRectangular: return .rectangular
    case .accessoryCorner: return .corner
    default: return .circular
    }
}

/// The corner of a watch face takes a small figure and a line curved round it.
private struct Cornered<Content: View>: View {
    @Environment(\.widgetFamily) private var widgetFamily
    let label: String
    var progress: Double?
    var tint: Color = GlanceLook.ember
    @ViewBuilder let content: () -> Content

    var body: some View {
        if widgetFamily == .accessoryCorner {
            if let progress {
                content().widgetCurvesContent().widgetLabel {
                    ProgressView(value: progress) { Text(label) }.tint(tint)
                }
            } else {
                content().widgetCurvesContent().widgetLabel { Text(label) }
            }
        } else {
            content()
        }
    }
}

private struct TrainingEntryView: View {
    @Environment(\.widgetFamily) private var widgetFamily
    let entry: GlanceEntry

    var body: some View {
        let v = TrainingGlance(g: entry.glance, family: family(widgetFamily), now: entry.date)
        Cornered(label: v.cornerLabel) { v }
    }
}

private struct DayEntryView: View {
    @Environment(\.widgetFamily) private var widgetFamily
    let entry: GlanceEntry

    var body: some View {
        let v = DayGlance(g: entry.glance, family: family(widgetFamily))
        Cornered(label: v.cornerLabel, progress: v.cornerProgress) { v }
    }
}

private struct StreakEntryView: View {
    @Environment(\.widgetFamily) private var widgetFamily
    let entry: GlanceEntry

    var body: some View {
        let v = StreakGlance(g: entry.glance, family: family(widgetFamily))
        Cornered(label: v.cornerLabel) { v }
    }
}

private struct WaterEntryView: View {
    @Environment(\.widgetFamily) private var widgetFamily
    let entry: GlanceEntry

    var body: some View {
        let v = WaterGlance(g: entry.glance, family: family(widgetFamily))
        Cornered(label: v.cornerLabel, progress: v.cornerProgress, tint: GlanceLook.water) { v }
    }
}

private struct FastEntryView: View {
    @Environment(\.widgetFamily) private var widgetFamily
    let entry: GlanceEntry

    var body: some View {
        let v = FastGlance(g: entry.glance, family: family(widgetFamily))
        Cornered(label: v.cornerLabel) { v }
    }
}

private let everyShape: [WidgetFamily] = [
    .accessoryCircular, .accessoryCorner, .accessoryInline, .accessoryRectangular,
]

struct TrainingComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "EmberWatchTraining", provider: GlanceProvider(kind: .training)) { entry in
            TrainingEntryView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Training")
        .description("The session under way with the set in hand, or your next session.")
        .supportedFamilies(everyShape)
    }
}

struct DayComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "EmberWatchDay", provider: GlanceProvider(kind: .day)) { entry in
            DayEntryView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Calories")
        .description("Calories left today.")
        .supportedFamilies(everyShape)
    }
}

struct StreakComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "EmberWatchStreak", provider: GlanceProvider(kind: .streak)) { entry in
            StreakEntryView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Streak")
        .description("Your streak, and whether today has kept it.")
        .supportedFamilies(everyShape)
    }
}

struct WaterComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "EmberWatchWater", provider: GlanceProvider(kind: .water)) { entry in
            WaterEntryView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Water")
        .description("Water today against your target.")
        .supportedFamilies(everyShape)
    }
}

struct FastComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "EmberWatchFast", provider: GlanceProvider(kind: .fast)) { entry in
            FastEntryView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Fasting")
        .description("How long your fast has run.")
        .supportedFamilies(everyShape)
    }
}
