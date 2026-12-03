import ActivityKit
import SwiftUI
import WidgetKit

// The session under way, on the lock screen and in the Dynamic Island: the exercise in hand, the set, and
// the rest counting down by itself, so the phone can stay in a pocket between sets. The app starts it when a
// session starts and brings it up to date as sets are ticked (EmberWidgetsPlugin). When the rest runs out
// the phone marks it stale, and it says which set to go for instead of showing 0:00.

private let liveEmber = Color(red: 1, green: 0.48, blue: 0.29)

struct WorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutAttributes.self) { context in
            WorkoutBanner(context: context)
                .padding(16)
                .activityBackgroundTint(Color.black.opacity(0.85))
                .activitySystemActionForegroundColor(.white)
                .widgetURL(Brand.link("train"))
        } dynamicIsland: { context in
            let s = context.state
            let resting = isResting(context)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(s.ex).font(.system(size: 15, weight: .bold)).lineLimit(1)
                        Text(setWords(s)).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(1)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if resting, let end = s.restEnd {
                        Text(timerInterval: Date()...end, countsDown: true)
                            .font(Brand.display(28)).monospacedDigit().foregroundStyle(liveEmber)
                            .multilineTextAlignment(.trailing).frame(maxWidth: 84)
                    } else {
                        Text(s.done ? "Done" : "Go").font(Brand.display(26)).foregroundStyle(liveEmber)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text(s.next.isEmpty ? context.attributes.name : "Then: \(s.next)")
                            .font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(1)
                        Spacer()
                        Text("Exercise \(min(s.exI, s.exN)) of \(s.exN)").font(.system(size: 12)).foregroundStyle(.secondary)
                    }
                    .padding(.horizontal, 4)
                }
            } compactLeading: {
                Text(s.sets > 0 ? "\(s.set)/\(s.sets)" : "Set").font(.system(size: 13, weight: .bold))
            } compactTrailing: {
                if resting, let end = s.restEnd {
                    Text(timerInterval: Date()...end, countsDown: true)
                        .font(.system(size: 13, weight: .bold)).monospacedDigit().foregroundStyle(liveEmber)
                        .frame(maxWidth: 44)
                } else {
                    Text(s.done ? "Done" : "Go").font(.system(size: 13, weight: .bold)).foregroundStyle(liveEmber)
                }
            } minimal: {
                if resting, let end = s.restEnd {
                    Text(timerInterval: Date()...end, countsDown: true)
                        .font(.system(size: 11, weight: .bold)).monospacedDigit().foregroundStyle(liveEmber)
                        .frame(maxWidth: 36)
                } else {
                    Circle().stroke(liveEmber, lineWidth: 2.5).padding(3)
                }
            }
            .widgetURL(Brand.link("train"))
            .keylineTint(liveEmber)
        }
    }
}

private func isResting(_ context: ActivityViewContext<WorkoutAttributes>) -> Bool {
    guard let end = context.state.restEnd else { return false }
    return !context.isStale && end > Date()
}
private func setWords(_ s: WorkoutAttributes.ContentState) -> String {
    if s.done { return "Every set ticked" }
    let set = s.sets > 0 ? "Set \(s.set) of \(s.sets)" : ""
    return [set, s.load].filter { !$0.isEmpty }.joined(separator: " · ")
}

struct WorkoutBanner: View {
    let context: ActivityViewContext<WorkoutAttributes>
    var body: some View {
        let s = context.state
        let resting = isResting(context)
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 2) {
                    Text((resting ? "\(s.label.isEmpty ? "Rest" : s.label) · " : "") + context.attributes.name)
                        .textCase(.uppercase).font(.system(size: 11, weight: .bold)).kerning(0.4)
                        .foregroundStyle(.white.opacity(0.7)).lineLimit(1)
                    if resting, let end = s.restEnd {
                        Text(timerInterval: Date()...end, countsDown: true)
                            .font(Brand.display(36)).monospacedDigit().foregroundStyle(liveEmber)
                    } else {
                        Text(s.done ? "All done" : "Go").font(Brand.display(36)).foregroundStyle(liveEmber)
                    }
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(s.ex).font(.system(size: 15, weight: .bold)).foregroundStyle(.white).lineLimit(1)
                    Text(setWords(s)).font(.system(size: 13)).foregroundStyle(.white.opacity(0.75)).lineLimit(1)
                }
            }
            if resting, let end = s.restEnd, s.restTotal > 0 {
                ProgressView(
                    timerInterval: end.addingTimeInterval(-Double(s.restTotal))...end, countsDown: true
                ) {
                    EmptyView()
                } currentValueLabel: {
                    EmptyView()
                }
                .tint(liveEmber)
            }
            Text(
                s.done
                    ? "Finish the session in Ember to save it."
                    : (s.next.isEmpty ? "Last exercise" : "Then: \(s.next)") + " · exercise \(min(s.exI, s.exN)) of \(s.exN)"
            )
            .font(.system(size: 12)).foregroundStyle(.white.opacity(0.7)).lineLimit(1)
        }
    }
}
