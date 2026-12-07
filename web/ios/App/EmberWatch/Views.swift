import SwiftUI
import WatchKit

/// Ember's colours on the watch: night green ground (the watch is always dark), one ember accent.
enum Look {
    static let ember = Color(red: 1.0, green: 0.478, blue: 0.290)
    static let onEmber = Color(red: 0.106, green: 0.051, blue: 0.024)
    static let good = Color(red: 0.435, green: 0.812, blue: 0.639)
    static let sub = Color(red: 0.624, green: 0.690, blue: 0.659)
    static let chip = Color(red: 0.106, green: 0.184, blue: 0.153)
}

struct RootView: View {
    @EnvironmentObject private var store: WatchStore
    @EnvironmentObject private var runner: WorkoutRunner

    var body: some View {
        NavigationStack {
            #if DEBUG && targetEnvironment(simulator)
            if EmberWatchSample.shot == "habits" {
                HabitsView()
            } else if EmberWatchSample.shot == "weigh" {
                WeighView(start: store.today?.kg ?? 0)
            } else if EmberWatchSample.shot == "face" || EmberWatchSample.shot == "stack" {
                GlanceGallery(stack: EmberWatchSample.shot == "stack")
            } else {
                main
            }
            #else
            main
            #endif
        }
        .tint(Look.ember)
        .task {
            // the app was closed with a session under way: the workout picks up where the session is
            if let s = store.session { await runner.begin(kind: s.kind) }
        }
    }
}

extension RootView {
    @ViewBuilder
    fileprivate var main: some View {
        if store.stale {
            Notice(
                title: "Update Ember",
                text: "Ember on your iPhone is newer than this. Update Ember on your watch, then come back.")
        } else if store.session != nil {
            SessionView()
        } else if let done = store.summary {
            SummaryView(summary: done)
        } else if !store.on {
            Notice(
                title: "Open Ember on your iPhone",
                text: "Sign in there and today's session will appear here.")
        } else {
            HomeView()
        }
    }
}

struct Notice: View {
    let title: String
    let text: String

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text(title).font(.headline)
                Text(text).font(.footnote).foregroundStyle(Look.sub)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 4)
        }
        .navigationTitle("Ember")
    }
}

/// With no session under way: today's session ready to start, then the day's quick logging.
struct HomeView: View {
    @EnvironmentObject private var store: WatchStore
    @State private var asking = false

    var body: some View {
        List {
            Section {
                if let plan = store.plan {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Next session").font(.caption2).foregroundStyle(Look.sub)
                        Text(plan.name).font(.headline).lineLimit(2)
                        Text(plan.items.count == 1 ? "1 exercise" : "\(plan.items.count) exercises")
                            .font(.footnote).foregroundStyle(Look.sub)
                    }
                    .listRowBackground(Color.clear)
                    Button {
                        store.start()
                    } label: {
                        Text("Start").font(.headline).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Look.ember)
                    .foregroundStyle(Look.onEmber)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 0, leading: 4, bottom: 0, trailing: 4))
                } else {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Nothing planned").font(.headline)
                        Text("Choose a programme in Ember on your iPhone and its next session will be here.")
                            .font(.caption2).foregroundStyle(Look.sub)
                    }
                    .listRowBackground(Color.clear)
                }
            }
            if let day = store.today {
                Section("Today") {
                    WaterRow(day: day)
                    if store.fresh, !day.habits.isEmpty {
                        NavigationLink {
                            HabitsView()
                        } label: {
                            QuickLabel(
                                icon: "checkmark.circle", title: "Habits",
                                detail: "\(day.habitsDone) of \(day.habits.count) done")
                        }
                    }
                    NavigationLink {
                        WeighView(start: day.kg)
                    } label: {
                        QuickLabel(
                            icon: "scalemass", title: "Weigh-in",
                            detail: day.kg > 0 ? "Last \(WFormat.amount(day.kg)) kg" : "Not yet logged")
                    }
                    if day.fast.on {
                        Button {
                            asking = true
                        } label: {
                            TimelineView(.periodic(from: Date(), by: 30)) { context in
                                QuickLabel(
                                    icon: "timer", title: "Fasting",
                                    detail: WFormat.hours(context.date.timeIntervalSince1970 * 1000 - day.fast.start)
                                        + " of \(day.fast.goal) h")
                            }
                        }
                        .confirmationDialog("End this fast?", isPresented: $asking, titleVisibility: .visible) {
                            Button("End fast") { store.fastEnd() }
                            Button("Keep going", role: .cancel) {}
                        }
                    } else {
                        Button {
                            store.fastStart()
                        } label: {
                            QuickLabel(icon: "timer", title: "Start a fast", detail: "Goal \(day.fast.goal) hours")
                        }
                    }
                }
            }
            if let plan = store.plan {
                Section("In the session") {
                    ForEach(Array(plan.items.enumerated()), id: \.offset) { _, it in
                        VStack(alignment: .leading, spacing: 1) {
                            Text(it.n).font(.footnote).lineLimit(2)
                            Text(it.reps.isEmpty ? "\(it.sets.count) sets" : "\(it.sets.count) × \(it.reps)")
                                .font(.caption2).foregroundStyle(Look.sub)
                        }
                    }
                }
            }
        }
        .navigationTitle("Ember")
    }
}

/// A row of the day's quick logging: an icon, what it is, and where it stands.
struct QuickLabel: View {
    let icon: String
    let title: String
    let detail: String
    var lines = 1

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: icon).font(.body).foregroundStyle(Look.ember).frame(width: 22)
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.footnote.weight(.semibold)).foregroundStyle(.white)
                Text(detail).font(.caption2).foregroundStyle(Look.sub).lineLimit(lines).minimumScaleFactor(0.8)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Water for the day against its target, with one button that adds a glass.
struct WaterRow: View {
    @EnvironmentObject private var store: WatchStore
    let day: WDay

    var body: some View {
        HStack(spacing: 6) {
            QuickLabel(
                icon: "drop", title: "Water",
                detail: day.waterT > 0
                    ? "\(WFormat.whole(day.water)) of \(WFormat.whole(day.waterT)) ml"
                    : "\(WFormat.whole(day.water)) ml",
                lines: 2)
            Spacer(minLength: 2)
            Button {
                store.water(day.step)
            } label: {
                Text("+\(day.step)").font(.footnote.weight(.semibold)).monospacedDigit()
                    .padding(.horizontal, 8).padding(.vertical, 5)
                    .background(Look.ember, in: Capsule())
                    .foregroundStyle(Look.onEmber)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Add \(day.step) millilitres of water")
        }
    }
}

/// The habits that can be ticked here. One that is ticked is taken back on the phone, not here.
struct HabitsView: View {
    @EnvironmentObject private var store: WatchStore

    var body: some View {
        List {
            ForEach(store.today?.habits ?? [], id: \.id) { h in
                Button {
                    if h.k == "amt" { store.add(habit: h.id) } else { store.tick(habit: h.id) }
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: h.done ? "checkmark.circle.fill" : h.k == "amt" ? "plus.circle" : "circle")
                            .font(.title3).foregroundStyle(h.done ? Look.good : Look.ember)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(h.t).font(.footnote).lineLimit(2)
                            if h.k == "amt" {
                                Text(
                                    "\(WFormat.amount(h.v)) of \(WFormat.amount(h.of))"
                                        + (h.u.isEmpty ? "" : " \(h.u)")
                                )
                                .font(.caption2).foregroundStyle(Look.sub)
                            }
                        }
                    }
                }
                .disabled(h.done && h.k != "amt")
                .accessibilityLabel(h.done ? "\(h.t), done" : h.t)
            }
        }
        .navigationTitle("Habits")
    }
}

/// A weigh-in: the crown turns the figure, starting from the last one.
struct WeighView: View {
    @EnvironmentObject private var store: WatchStore
    @Environment(\.dismiss) private var dismiss
    let start: Double
    @State private var kg = 0.0
    @FocusState private var turning: Bool

    var body: some View {
        VStack(spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(String(format: "%.1f", kg))
                    .font(.system(size: 40, weight: .semibold, design: .rounded)).monospacedDigit()
                Text("kg").font(.footnote).foregroundStyle(Look.sub)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .background(Look.chip, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Look.ember, lineWidth: 1.5))
            .focusable(true)
            .focused($turning)
            .digitalCrownRotation(
                $kg, from: 25, through: 400, by: 0.1, sensitivity: .medium, isContinuous: false,
                isHapticFeedbackEnabled: true)
            Text("Turn the crown").font(.caption2).foregroundStyle(Look.sub)
            Spacer(minLength: 0)
            Button {
                store.weigh(kg)
                dismiss()
            } label: {
                Text("Save").font(.headline).frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(Look.ember)
            .foregroundStyle(Look.onEmber)
        }
        .padding(.horizontal, 4)
        .navigationTitle("Weigh-in")
        .onAppear {
            kg = start > 0 ? start : 70
            turning = true
        }
        .onChange(of: start) {
            // the last weigh-in arrived after the screen opened, and the crown has not been turned yet
            if kg == 70, start > 0 { kg = start }
        }
    }
}

/// The session under way: the set in hand, every exercise, and the way out.
struct SessionView: View {
    @EnvironmentObject private var store: WatchStore
    @State private var page = 0

    var body: some View {
        TabView(selection: $page) {
            NowView().tag(0)
            ExercisesView(page: $page).tag(1)
            EndView().tag(2)
        }
        .tabViewStyle(.page)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// The exercise in hand: its set, the weight and the count to change with the crown, and one button.
struct NowView: View {
    @EnvironmentObject private var store: WatchStore
    @EnvironmentObject private var runner: WorkoutRunner

    private enum Field: Hashable { case weight, count }

    @State private var w = 0.0
    @State private var r = 0.0
    @FocusState private var field: Field?

    private var at: (i: Int, j: Int)? {
        guard let s = store.session else { return nil }
        let i = store.focus.flatMap { s.items.indices.contains($0) && !s.items[$0].finished ? $0 : nil } ?? s.current
        guard let i = i, let j = s.items[i].sets.firstIndex(where: { !$0.done }) else { return nil }
        return (i, j)
    }

    /// Changes when the set in hand does, so the weight and count are read afresh.
    private var key: String {
        guard let s = store.session, let at = at else { return "none" }
        return "\(Int(s.start))-\(at.i)-\(at.j)-\(s.items[at.i].sets[at.j].w)"
    }

    var body: some View {
        Group {
            if let s = store.session, let t = s.timer, t.endDate > Date() {
                RestView(timer: t, next: nextLine(s))
            } else if let s = store.session, let at = at {
                set(s, at.i, at.j)
            } else {
                VStack(spacing: 6) {
                    Image(systemName: "checkmark.circle.fill").font(.title2).foregroundStyle(Look.good)
                    Text("Every set done").font(.headline)
                    Text("Swipe across to finish.").font(.footnote).foregroundStyle(Look.sub)
                }
            }
        }
        .onAppear { load() }
        .onChange(of: key) { load() }
        .onChange(of: w) { hold() }
        .onChange(of: r) { hold() }
        .onDisappear { store.hand = nil }
    }

    /// The Action button ticks what is on this screen: the store is told the figures as they stand.
    private func hold() {
        guard let s = store.session, let at = at else {
            store.hand = nil
            return
        }
        store.hand = (s.start, at.i, at.j, w, r)
    }

    private func nextLine(_ s: WSession) -> String {
        guard let at = at else { return "" }
        let it = s.items[at.i]
        return "\(it.n), set \(at.j + 1) of \(it.sets.count)"
    }

    private func load() {
        guard let s = store.session, let at = at else { return }
        let it = s.items[at.i]
        // a set with no weight of its own takes the one before it
        let before = at.j > 0 ? it.sets[at.j - 1].w : 0
        w = it.sets[at.j].w > 0 ? it.sets[at.j].w : before
        r = it.sets[at.j].r > 0 ? it.sets[at.j].r : Double(it.hi)
        if field == nil { field = it.wt ? .weight : .count }
        hold()
    }

    @ViewBuilder
    private func set(_ s: WSession, _ i: Int, _ j: Int) -> some View {
        let it = s.items[i]
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline) {
                Text("Set \(j + 1) of \(it.sets.count)" + (it.reps.isEmpty ? "" : " · \(it.reps)"))
                    .font(.caption2).foregroundStyle(Look.sub).lineLimit(1)
                Spacer(minLength: 2)
                if runner.bpm > 0 {
                    Label("\(runner.bpm)", systemImage: "heart.fill")
                        .font(.caption2).foregroundStyle(Look.ember).labelStyle(.titleAndIcon)
                }
            }
            Text(it.n).font(.headline).lineLimit(2).minimumScaleFactor(0.8)
            HStack(spacing: 6) {
                if it.wt {
                    ValueBox(value: WFormat.amount(w), unit: "kg", on: field == .weight)
                        .focusable(true)
                        .focused($field, equals: .weight)
                        .digitalCrownRotation(
                            $w, from: 0, through: 500, by: 0.5, sensitivity: .medium, isContinuous: false,
                            isHapticFeedbackEnabled: true
                        )
                        .onTapGesture { field = .weight }
                }
                ValueBox(value: WFormat.amount(r), unit: WFormat.unit(it.u), on: field == .count)
                    .focusable(true)
                    .focused($field, equals: .count)
                    .digitalCrownRotation(
                        $r, from: 0, through: 600, by: 1, sensitivity: .low, isContinuous: false,
                        isHapticFeedbackEnabled: true
                    )
                    .onTapGesture { field = .count }
            }
            if !it.tip.isEmpty {
                Text(it.tip).font(.caption2).foregroundStyle(Look.good).lineLimit(2).minimumScaleFactor(0.8)
            }
            Spacer(minLength: 0)
            Button {
                store.tick(i, j, w: it.wt ? w : 0, r: r)
            } label: {
                Label("Done", systemImage: "checkmark").font(.headline).frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(Look.ember)
            .foregroundStyle(Look.onEmber)
            .modifier(DoubleTap())
            .accessibilityLabel("Set \(j + 1) done")
        }
        .padding(.horizontal, 4)
    }
}

/// On watches that have it, a double tap of finger and thumb presses the button.
struct DoubleTap: ViewModifier {
    func body(content: Content) -> some View {
        if #available(watchOS 11.0, *) {
            content.handGestureShortcut(.primaryAction)
        } else {
            content
        }
    }
}

struct ValueBox: View {
    let value: String
    let unit: String
    let on: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
            Text(value).font(.system(size: 24, weight: .semibold, design: .rounded)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.7)
            Text(unit).font(.caption2).foregroundStyle(Look.sub).lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 7)
        .background(Look.chip, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .stroke(on ? Look.ember : Color.clear, lineWidth: 1.5)
        )
        .accessibilityElement(children: .combine)
    }
}

/// The rest counting down as a ring, with what comes next under it.
struct RestView: View {
    @EnvironmentObject private var store: WatchStore
    let timer: WTimer
    let next: String

    var body: some View {
        VStack(spacing: 4) {
            TimelineView(.periodic(from: Date(), by: 1)) { context in
                let left = max(0, timer.endDate.timeIntervalSince(context.date))
                ZStack {
                    Circle().stroke(Look.chip, lineWidth: 7)
                    Circle()
                        .trim(from: 0, to: timer.total > 0 ? min(1, left / Double(timer.total)) : 0)
                        .stroke(Look.ember, style: StrokeStyle(lineWidth: 7, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    VStack(spacing: 0) {
                        Text(clock(left)).font(.system(.title2, design: .rounded).weight(.semibold)).monospacedDigit()
                        Text(timer.label).font(.caption2).foregroundStyle(Look.sub)
                    }
                }
                .padding(4)
            }
            if !next.isEmpty {
                Text("Next: " + next).font(.caption2).foregroundStyle(Look.sub).lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            HStack(spacing: 4) {
                Button("-15") { store.rest(by: -15) }
                Button("Skip") { store.skipRest() }.modifier(DoubleTap())
                Button("+15") { store.rest(by: 15) }
            }
            .font(.footnote)
            .buttonStyle(.bordered)
            .controlSize(.small)
        }
        .padding(.horizontal, 4)
    }

    private func clock(_ seconds: Double) -> String {
        let s = Int(seconds.rounded(.up))
        return "\(s / 60):" + String(format: "%02d", s % 60)
    }
}

/// Every exercise of the session, with how far each has got. A tap brings one to the front.
struct ExercisesView: View {
    @EnvironmentObject private var store: WatchStore
    @Binding var page: Int

    var body: some View {
        List {
            if let s = store.session {
                ForEach(Array(s.items.enumerated()), id: \.offset) { i, it in
                    Button {
                        store.focus = it.finished ? nil : i
                        page = 0
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 1) {
                                Text(it.n).font(.footnote).lineLimit(2)
                                Text(
                                    (it.ss == 1 ? "Straight on · " : "")
                                        + "\(it.doneCount) of \(it.sets.count)"
                                        + (it.reps.isEmpty ? "" : " · \(it.reps)")
                                )
                                .font(.caption2).foregroundStyle(Look.sub)
                            }
                            Spacer(minLength: 2)
                            if it.finished {
                                Image(systemName: "checkmark").foregroundStyle(Look.good)
                                    .accessibilityLabel("Done")
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Exercises")
    }
}

/// The way out: finish, with whether something hurt, or throw the session away.
struct EndView: View {
    @EnvironmentObject private var store: WatchStore
    @State private var hurt = false
    @State private var asking = false
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                if let s = store.session {
                    HStack {
                        Text(s.startDate, style: .timer).font(.system(.title3, design: .rounded)).monospacedDigit()
                        Spacer()
                        Text(s.setsDone == 1 ? "1 set" : "\(s.setsDone) sets").font(.footnote)
                            .foregroundStyle(Look.sub)
                    }
                    Toggle("Something hurt", isOn: $hurt).font(.footnote)
                    Button {
                        busy = true
                        Task {
                            await store.finish(hurt: hurt)
                            busy = false
                        }
                    } label: {
                        Text("Finish session").font(.headline).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Look.ember)
                    .foregroundStyle(Look.onEmber)
                    .disabled(busy || s.setsDone == 0)
                    if s.setsDone == 0 {
                        Text("Tick at least one set before you finish.").font(.caption2).foregroundStyle(Look.sub)
                    }
                    Button("Discard", role: .destructive) { asking = true }
                        .font(.footnote)
                        .disabled(busy)
                }
            }
            .padding(.horizontal, 2)
        }
        .confirmationDialog("Discard this session?", isPresented: $asking, titleVisibility: .visible) {
            Button("Discard", role: .destructive) {
                Task { await store.discard() }
            }
            Button("Keep going", role: .cancel) {}
        } message: {
            Text("Nothing from it will be kept.")
        }
    }
}

/// What a finished session came to.
struct SummaryView: View {
    @EnvironmentObject private var store: WatchStore
    let summary: WSummary

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text("Session complete").font(.headline)
                Text(summary.name).font(.footnote).foregroundStyle(Look.sub).lineLimit(2)
                row("Time", "\(summary.minutes) min")
                row("Sets", "\(summary.sets)")
                if summary.hr > 0 { row("Average heart rate", "\(summary.hr)") }
                if summary.hx > 0 { row("Highest", "\(summary.hx)") }
                Text(
                    summary.saved
                        ? "Saved to Apple Health. It joins your Ember diary when you next open Ember on your iPhone."
                        : "It joins your Ember diary when you next open Ember on your iPhone."
                )
                .font(.caption2).foregroundStyle(Look.sub)
                Button("Done") { store.summary = nil }
                    .buttonStyle(.bordered)
            }
            .padding(.horizontal, 2)
        }
        .navigationTitle("Ember")
    }

    private func row(_ name: String, _ value: String) -> some View {
        HStack {
            Text(name).font(.footnote).foregroundStyle(Look.sub)
            Spacer()
            Text(value).font(.footnote).monospacedDigit()
        }
    }
}

#if DEBUG && targetEnvironment(simulator)
/// For pictures in the simulator only: the complications laid out in the app, each drawn by the very view
/// the watch face uses, from the glance the app has just written. It is not a watch face, and says so.
struct GlanceGallery: View {
    @EnvironmentObject private var store: WatchStore
    let stack: Bool

    private func small<V: View>(_ title: String, _ view: V) -> some View {
        VStack(spacing: 2) {
            view.frame(width: 46, height: 46)
            Text(title).font(.system(size: 9)).foregroundStyle(Look.sub)
        }
        .frame(maxWidth: .infinity)
    }

    private func wide<V: View>(_ view: V) -> some View {
        view
            .padding(8)
            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
            .background(Look.chip, in: RoundedRectangle(cornerRadius: 14))
    }

    var body: some View {
        // read after the store has saved, which is when the complications are told too
        let _ = store.day
        let _ = store.session
        let g = WGlanceBox.read()
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                Text(stack ? "Sample: in the Smart Stack" : "Sample: complications")
                    .font(.caption2).foregroundStyle(Look.sub)
                if stack {
                    wide(TrainingGlance(g: g, family: .rectangular))
                    wide(FastGlance(g: g, family: .rectangular))
                    wide(DayGlance(g: g, family: .rectangular))
                } else {
                    HStack(spacing: 2) {
                        small("Calories", DayGlance(g: g, family: .circular))
                        small("Streak", StreakGlance(g: g, family: .circular))
                        small("Water", WaterGlance(g: g, family: .circular))
                    }
                    HStack(spacing: 2) {
                        small("Fasting", FastGlance(g: g, family: .circular))
                        small("Training", TrainingGlance(g: g, family: .circular))
                        Color.clear.frame(maxWidth: .infinity)
                    }
                    DayGlance(g: g, family: .inline).font(.caption2)
                    TrainingGlance(g: g, family: .inline).font(.caption2)
                }
            }
            .padding(.horizontal, 4)
        }
    }
}
#endif
