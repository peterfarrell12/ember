# Widget pictures

Every iPhone widget, drawn from its own SwiftUI view with the example data the widget gallery shows
(`Snapshot.example` in `web/ios/App/EmberWidgets/Provider.swift`). The figures and clients are examples,
not anyone's real data.

- `sheet-client-*`: the everyday widgets at small, medium and large, light and dark
- `sheet-coach-*`: the coach widgets
- `sheet-home-*`: both together
- `sheet-lockscreen.png`: the lock screen sizes

They were drawn off screen at 3x, at 170 x 170, 364 x 170 and 364 x 382 points, with 16 points of padding
and a 22 point corner. The drawing tool cannot draw a timer-driven progress view, so the fasting bar and
ring are drawn at the same moment's value with a plain bar and gauge. Journey's lock screen bar is left out
because the tool cannot draw it either. In the real widget gallery both draw as intended.
