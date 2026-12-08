import SwiftUI
import WidgetKit

// Every widget Ember has. iOS lists them all to everyone, so the coach's are named "Coach: ..." and one
// added by someone who is not a coach says so and shows nothing else.

@main
struct EmberWidgetsBundle: WidgetBundle {
    var body: some Widget {
        // A bundle is not itself a Widget; its body is, and a bundle holds at most ten entries.
        ClientWidgets().body
        MoreClientWidgets().body
        CoachWidgets().body
        LiveAndControls().body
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
        SayWidget()
        UsualsWidget()
        ProteinWidget()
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
            PhotoControl()
            WaterControl()
        }
    }
}
