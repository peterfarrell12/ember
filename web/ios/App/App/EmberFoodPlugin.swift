import Capacitor
import Foundation
import HealthKit

/// Reads food a person logged in another app (MyFitnessPal, Cronometer, MacroFactor) and that app saved to
/// Apple Health: calories, protein, carbohydrate and fat, and the food's own name where the app gave one. The
/// health plugin the rest of the app uses can read only calories, so this is Ember's own. It only reads, only
/// these four figures, and only after the person switches "Food from another app" on under Apps and devices,
/// which is where iOS asks for the permission. Nothing is written to Apple Health and nothing here leaves the
/// phone: the figures go to the web app (web/src/app/foodhealth.js), which lays them into the person's own
/// diary exactly as the other app saved them.
@objc(EmberFoodPlugin)
public class EmberFoodPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EmberFoodPlugin"
    public let jsName = "EmberFood"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
    ]

    private let store = HKHealthStore()

    /// The four figures: the letter the web app knows each by, its type in Apple Health and its unit.
    private func kinds() -> [(String, HKQuantityType, HKUnit)] {
        let wanted: [(String, HKQuantityTypeIdentifier, HKUnit)] = [
            ("k", .dietaryEnergyConsumed, HKUnit.kilocalorie()),
            ("p", .dietaryProtein, HKUnit.gram()),
            ("c", .dietaryCarbohydrates, HKUnit.gram()),
            ("f", .dietaryFatTotal, HKUnit.gram()),
        ]
        var out: [(String, HKQuantityType, HKUnit)] = []
        for (kind, id, unit) in wanted {
            if let type = HKObjectType.quantityType(forIdentifier: id) {
                out.append((kind, type, unit))
            }
        }
        return out
    }

    /// What is gathered while the questions to Apple Health are out, each answering on a queue of its own.
    private final class Found {
        let lock = NSLock()
        var rows: [[String: Any]] = []
        var names: [String: String] = [:]
    }

    /// True where Apple Health exists (an iPhone, not an iPad without it).
    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["ok": HKHealthStore.isHealthDataAvailable() && !kinds().isEmpty])
    }

    /// Asks iOS for permission to read the four figures. iOS never says whether reading was allowed, so this
    /// resolves `asked: true` once the question has been put (or was put before).
    @objc func request(_ call: CAPPluginCall) {
        let types = Set(kinds().map { $0.1 as HKObjectType })
        guard HKHealthStore.isHealthDataAvailable(), !types.isEmpty else {
            return call.resolve(["asked": false])
        }
        store.requestAuthorization(toShare: nil, read: types) { done, _ in
            call.resolve(["asked": done])
        }
    }

    /// Every figure saved between `start` and `end` (ISO 8601), oldest first: `kind` k, p, c or f, `v` in
    /// kilocalories or grams, `start` when it was eaten, `src` the name of the app that saved it and `bid`
    /// its identifier, and `name` where the app said which food it was. Ember's own saved days come back
    /// too; the web app leaves them out by `bid`.
    @objc func read(_ call: CAPPluginCall) {
        let wanted = kinds()
        guard HKHealthStore.isHealthDataAvailable(), !wanted.isEmpty else {
            return call.resolve(["samples": []])
        }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        func moment(_ text: String?) -> Date? {
            guard let text = text else { return nil }
            return iso.date(from: text) ?? plain.date(from: text)
        }
        let end = moment(call.getString("end")) ?? Date()
        let start = moment(call.getString("start"))
            ?? Calendar.current.date(byAdding: .day, value: -7, to: end)
            ?? Date.distantPast
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
        let found = Found()
        let group = DispatchGroup()

        for (kind, type, unit) in wanted {
            group.enter()
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: 5000, sortDescriptors: [sort]) {
                _, samples, _ in
                var rows: [[String: Any]] = []
                for case let sample as HKQuantitySample in samples ?? [] {
                    guard sample.quantity.is(compatibleWith: unit) else { continue }
                    var row: [String: Any] = [
                        "id": sample.uuid.uuidString,
                        "kind": kind,
                        "v": sample.quantity.doubleValue(for: unit),
                        "start": iso.string(from: sample.startDate),
                        "src": sample.sourceRevision.source.name,
                        "bid": sample.sourceRevision.source.bundleIdentifier,
                    ]
                    if let name = sample.metadata?[HKMetadataKeyFoodType] as? String, !name.isEmpty {
                        row["name"] = name
                    }
                    rows.append(row)
                }
                found.lock.lock()
                found.rows.append(contentsOf: rows)
                found.lock.unlock()
                group.leave()
            }
            store.execute(query)
        }

        // An app that saves each food as a whole (a "food correlation") puts the food's name on that, not on
        // the figures inside it. Only figures the person allowed Ember to read are inside what comes back.
        if let food = HKObjectType.correlationType(forIdentifier: .food) {
            group.enter()
            let query = HKSampleQuery(sampleType: food, predicate: predicate, limit: 5000, sortDescriptors: [sort]) {
                _, samples, _ in
                var names: [String: String] = [:]
                for case let whole as HKCorrelation in samples ?? [] {
                    guard let name = whole.metadata?[HKMetadataKeyFoodType] as? String, !name.isEmpty else { continue }
                    for part in whole.objects {
                        names[part.uuid.uuidString] = name
                    }
                }
                found.lock.lock()
                found.names.merge(names) { first, _ in first }
                found.lock.unlock()
                group.leave()
            }
            store.execute(query)
        }

        group.notify(queue: DispatchQueue.global(qos: .userInitiated)) {
            found.lock.lock()
            var rows = found.rows
            let names = found.names
            found.lock.unlock()
            for index in rows.indices {
                if rows[index]["name"] == nil, let id = rows[index]["id"] as? String, let name = names[id] {
                    rows[index]["name"] = name
                }
                rows[index].removeValue(forKey: "id")
            }
            call.resolve(["samples": rows])
        }
    }
}
