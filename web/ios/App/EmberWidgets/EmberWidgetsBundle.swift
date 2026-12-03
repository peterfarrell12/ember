import SwiftUI
import WidgetKit

// Every widget Ember has. iOS lists them all to everyone, so the coach's are named "Coach: ..." and one
// added by someone who is not a coach says so and shows nothing else.

@main
struct EmberWidgetsBundle: WidgetBundle {
    var body: some Widget {
        ClientWidgets()
        MoreClientWidgets()
        CoachWidgets()
        LiveAndControls()
    }
}

struct ClientWidgets: WidgetBundle {
    var body: some Widget {
        TodayWidget()
        TodoWidget()
        QuickLogWidget()
        StreakWidget()
        TrainingWidget()
        FastingWidget()
        WaterWidget()
    }
}

struct MoreClientWidgets: WidgetBundle {
    var body: some Widget {
        RecoveryWidget()
        WeightWidget()
        MyCoachWidget()
        NextMealWidget()
        JourneyWidget()
    }
}

struct CoachWidgets: WidgetBundle {
    var body: some Widget {
        DeskWidget()
        DayAheadWidget()
        CheckinsWidget()
        MessagesWidget()
        HabitsDeskWidget()
        OneClientWidget()
    }
}

struct LiveAndControls: WidgetBundle {
    var body: some Widget {
        WorkoutLiveActivity()
        if #available(iOS 18.0, *) {
            ScanControl()
            TalkControl()
            FastControl()
        }
    }
}
