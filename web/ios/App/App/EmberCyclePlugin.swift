import Capacitor
import Foundation
import HealthKit

/// Reads the period days a person has logged in Apple Health, for Ember's cycle tracking. The health plugin
/// the rest of the app uses has no cycle types, so this is Ember's own. It only reads, it only reads
/// menstrual flow, and only after the person switches "Read periods from Apple Health" on in Settings, which
/// is where iOS asks for the permission. Nothing is written to Apple Health and nothing here leaves the phone:
/// the days go to the web app (web/src/app/cyclehealth.js), which lays them into the person's own cycle record.
@objc(EmberCyclePlugin)
public class EmberCyclePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EmberCyclePlugin"
    public let jsName = "EmberCycle"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
    ]

    private let store = HKHealthStore()
    private var flowType: HKCategoryType? { HKObjectType.categoryType(forIdentifier: .menstrualFlow) }

    /// True where Apple Health exists (an iPhone, not an iPad without it).
    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["ok": HKHealthStore.isHealthDataAvailable() && flowType != nil])
    }

    /// Asks iOS for permission to read menstrual flow. iOS never says whether reading was allowed, so this
    /// resolves `asked: true` once the question has been put (or was put before).
    @objc func request(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let type = flowType else {
            return call.resolve(["asked": false])
        }
        store.requestAuthorization(toShare: nil, read: [type]) { done, _ in
            call.resolve(["asked": done])
        }
    }

    /// The days with bleeding logged since `since` (yyyy-MM-dd), oldest first: each `date` in the phone's own
    /// calendar, `flow` 1 light, 2 medium, 3 heavy or 0 where Apple Health holds no amount, and `start` where
    /// the entry is marked as the first day of a period. A day marked as no flow is left out.
    @objc func read(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), let type = flowType else {
            return call.resolve(["days": []])
        }
        let fmt = DateFormatter()
        fmt.calendar = Calendar(identifier: .gregorian)
        fmt.locale = Locale(identifier: "en_US_POSIX")
        fmt.timeZone = TimeZone.current
        fmt.dateFormat = "yyyy-MM-dd"
        let from = fmt.date(from: call.getString("since") ?? "")
            ?? Calendar.current.date(byAdding: .day, value: -200, to: Date())
            ?? Date.distantPast
        let predicate = HKQuery.predicateForSamples(withStart: from, end: Date(), options: [])
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
        let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: 2000, sortDescriptors: [sort]) {
            _, samples, _ in
            var days: [[String: Any]] = []
            for case let sample as HKCategorySample in samples ?? [] {
                // HKCategoryValueMenstrualFlow: 1 unspecified, 2 light, 3 medium, 4 heavy, 5 none
                let flow: Int
                switch sample.value {
                case 2: flow = 1
                case 3: flow = 2
                case 4: flow = 3
                case 5: continue
                default: flow = 0
                }
                let start = (sample.metadata?[HKMetadataKeyMenstrualCycleStart] as? Bool) ?? false
                days.append(["date": fmt.string(from: sample.startDate), "flow": flow, "start": start])
            }
            call.resolve(["days": days])
        }
        store.execute(query)
    }
}
