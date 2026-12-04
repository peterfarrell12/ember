import ARKit
import Capacitor
import UIKit

/// The camera for a meal photo on an iPhone with a LiDAR sensor: one picture, and with it the distance to
/// each point the sensor can see. The measuring itself is done by the web app on the phone
/// (web/src/app/depthmeasure.js); nothing here leaves the device or is kept. The JavaScript side is
/// web/src/app/depthcam.js.
///
/// On an iPhone with no LiDAR sensor the same screen finds the table as the phone is moved a little, and
/// sends the picture with where that surface is. That gives the picture's real size and no heights.
@objc(EmberDepthPlugin)
public class EmberDepthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EmberDepthPlugin"
    public let jsName = "EmberDepth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "capture", returnType: CAPPluginReturnPromise),
    ]

    /// True on a phone whose camera can report depth (a LiDAR sensor).
    static var supported: Bool {
        ARWorldTrackingConfiguration.isSupported
            && ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
    }

    /// True on a phone that can follow its own movement, and so find a table and how far off it is.
    static var canScale: Bool { ARWorldTrackingConfiguration.isSupported }

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["depth": EmberDepthPlugin.supported, "scale": EmberDepthPlugin.canScale])
    }

    /// Opens the camera over the app. Resolves with `status`: "ok" and the picture with its depth,
    /// "ordinary" when the person asks for an ordinary photo instead, "cancelled", "denied" when the camera
    /// is not allowed, "unsupported" on a phone with no depth sensor, or "failed".
    @objc func capture(_ call: CAPPluginCall) {
        guard EmberDepthPlugin.canScale else { return call.resolve(["status": "unsupported"]) }
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else { return call.resolve(["status": "failed"]) }
            let camera = DepthCameraController()
            camera.modalPresentationStyle = .fullScreen
            camera.finished = { result in call.resolve(result) }
            host.present(camera, animated: true)
        }
    }
}

/// The camera screen: the live picture, one line of guidance, the shutter, and the two ways out.
final class DepthCameraController: UIViewController, ARSessionDelegate {
    var finished: (([String: Any]) -> Void)?

    private let scene = ARSCNView()
    private let hint = UILabel()
    private let shutter = UIButton(type: .custom)
    private var lastHint = Date.distantPast
    private var ended = false

    override var prefersStatusBarHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        scene.frame = view.bounds
        scene.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        scene.session.delegate = self
        scene.automaticallyUpdatesLighting = false
        view.addSubview(scene)

        hint.text = "Hold the phone above the food"
        hint.textColor = .white
        hint.font = .systemFont(ofSize: 15, weight: .semibold)
        hint.textAlignment = .center
        hint.numberOfLines = 2
        hint.backgroundColor = UIColor.black.withAlphaComponent(0.55)
        hint.layer.cornerRadius = 12
        hint.layer.masksToBounds = true
        hint.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(hint)

        shutter.backgroundColor = .white
        shutter.layer.cornerRadius = 36
        shutter.layer.borderWidth = 4
        shutter.layer.borderColor = UIColor.white.withAlphaComponent(0.4).cgColor
        shutter.accessibilityLabel = "Take the photo"
        shutter.translatesAutoresizingMaskIntoConstraints = false
        shutter.addTarget(self, action: #selector(take), for: .touchUpInside)
        view.addSubview(shutter)

        let cancel = textButton("Cancel", #selector(cancelled))
        let ordinary = textButton("Ordinary photo", #selector(ordinaryPhoto))
        view.addSubview(cancel)
        view.addSubview(ordinary)

        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            hint.topAnchor.constraint(equalTo: safe.topAnchor, constant: 16),
            hint.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            hint.widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor, constant: -32),
            hint.widthAnchor.constraint(greaterThanOrEqualToConstant: 220),
            hint.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),

            shutter.widthAnchor.constraint(equalToConstant: 72),
            shutter.heightAnchor.constraint(equalToConstant: 72),
            shutter.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            shutter.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -24),

            cancel.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 20),
            cancel.centerYAnchor.constraint(equalTo: shutter.centerYAnchor),
            ordinary.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -20),
            ordinary.centerYAnchor.constraint(equalTo: shutter.centerYAnchor),
        ])
    }

    private func textButton(_ title: String, _ action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.setTitleColor(.white, for: .normal)
        b.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
        b.translatesAutoresizingMaskIntoConstraints = false
        b.addTarget(self, action: action, for: .touchUpInside)
        return b
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        let config = ARWorldTrackingConfiguration()
        config.worldAlignment = .gravity
        if EmberDepthPlugin.supported, ARWorldTrackingConfiguration.supportsFrameSemantics(.smoothedSceneDepth) {
            config.frameSemantics.insert(.smoothedSceneDepth)
        }
        if EmberDepthPlugin.supported {
            config.frameSemantics.insert(.sceneDepth)
        } else {
            // no depth sensor: the table is found from how the picture shifts as the phone moves
            config.planeDetection = [.horizontal]
        }
        scene.session.run(config)
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        scene.session.pause()
    }

    /// One line that helps the person hold the phone where the sensor measures best. A few times a second.
    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard Date().timeIntervalSince(lastHint) > 0.3 else { return }
        lastHint = Date()
        // how far the camera's line of sight is from straight down, and how far away the middle of the picture is
        let down = frame.camera.transform.columns.2.y
        var text = "Ready. Keep all of the food in view"
        if down < 0.82 {
            text = "Hold the phone more directly above the food"
        } else if let depth = frame.sceneDepth?.depthMap, let metres = DepthCameraController.middle(of: depth) {
            if metres > 0.6 {
                text = "Move closer"
            } else if metres < 0.2 {
                text = "Move back a little"
            }
        } else if !EmberDepthPlugin.supported {
            if let metres = surface(in: frame) {
                if metres > 0.6 {
                    text = "Move closer"
                } else if metres < 0.2 {
                    text = "Move back a little"
                }
            } else {
                text = "Move the phone slowly from side to side so it can find the table"
            }
        }
        if hint.text != text { hint.text = text }
    }

    func session(_ session: ARSession, didFailWithError error: Error) {
        let denied = (error as? ARError)?.code == .cameraUnauthorized
        end(["status": denied ? "denied" : "failed"])
    }

    @objc private func cancelled() { end(["status": "cancelled"]) }
    @objc private func ordinaryPhoto() { end(["status": "ordinary"]) }

    @objc private func take() {
        guard let frame = scene.session.currentFrame else { return end(["status": "failed"]) }
        let turn = view.window?.windowScene?.interfaceOrientation ?? .portrait
        let depth = frame.smoothedSceneDepth ?? frame.sceneDepth
        if EmberDepthPlugin.supported && depth == nil { return end(["status": "failed"]) }
        // with no depth, the surface under the middle of the picture, if one has been found yet
        let plane: Float? = depth == nil ? surface(in: frame) : nil
        guard let shot = DepthCameraController.pack(frame: frame, depth: depth, plane: plane, turn: turn) else {
            return end(["status": "failed"])
        }
        end(shot)
    }

    /// How far below the camera the level surface under the middle of the picture is, in metres, measured
    /// straight up from it. Nil until the phone has found such a surface.
    private func surface(in frame: ARFrame) -> Float? {
        let query = frame.raycastQuery(
            from: CGPoint(x: 0.5, y: 0.5), allowing: .existingPlaneGeometry, alignment: .horizontal)
        guard let hit = scene.session.raycast(query).first else { return nil }
        let height = frame.camera.transform.columns.3.y - hit.worldTransform.columns.3.y
        return height.isFinite && height > 0.05 && height < 2 ? height : nil
    }

    private func end(_ result: [String: Any]) {
        guard !ended else { return }
        ended = true
        scene.session.pause()
        let done = finished
        finished = nil
        DispatchQueue.main.async {
            self.dismiss(animated: true) { done?(result) }
        }
    }

    /// The distance to the middle of the picture, in metres.
    private static func middle(of map: CVPixelBuffer) -> Float? {
        CVPixelBufferLockBaseAddress(map, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(map) else { return nil }
        let w = CVPixelBufferGetWidth(map), h = CVPixelBufferGetHeight(map)
        let row = base.advanced(by: (h / 2) * CVPixelBufferGetBytesPerRow(map))
        let v = row.assumingMemoryBound(to: Float32.self)[w / 2]
        return v.isFinite && v > 0 ? v : nil
    }

    /// The picture as a JPEG standing upright, and the depth map as the web app expects it: distances in
    /// whole millimetres (two bytes each, low byte first), the sensor's confidence in each (one byte),
    /// the camera's geometry at the depth map's size, and which way is up. The depth map stays in the
    /// sensor's own orientation; `rot` says how far the picture was turned clockwise to stand it upright.
    private static func pack(frame: ARFrame, depth: ARDepthData?, plane: Float?, turn: UIInterfaceOrientation) -> [String: Any]? {
        let rot: Int
        let orientation: CGImagePropertyOrientation
        switch turn {
        case .landscapeRight:
            rot = 0
            orientation = .up
        case .landscapeLeft:
            rot = 180
            orientation = .down
        case .portraitUpsideDown:
            rot = 270
            orientation = .left
        default:
            rot = 90
            orientation = .right
        }

        // the photo, no larger than 1600 on its long side
        var image = CIImage(cvPixelBuffer: frame.capturedImage).oriented(orientation)
        let long = max(image.extent.width, image.extent.height)
        if long > 1600 {
            let s = 1600 / long
            image = image.transformed(by: CGAffineTransform(scaleX: s, y: s))
        }
        let context = CIContext()
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
            let jpeg = context.jpegRepresentation(
                of: image, colorSpace: space,
                options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.85])
        else { return nil }

        // the camera's geometry, and which way is up as the camera sees it: x to the right of the sensor's
        // picture, y down it, z away
        let k = frame.camera.intrinsics
        let size = frame.camera.imageResolution
        let t = frame.camera.transform
        let up: [Float] = [t.columns.0.y, -t.columns.1.y, -t.columns.2.y]

        guard let depth = depth else {
            // no depth sensor: the picture, the camera's geometry at a nominal size, and the surface if found.
            // `plane` is how far the camera is above it, so that up . P + plane = 0 for a point P on it.
            let dw = 256, dh = 192
            let sx = Float(dw) / Float(size.width), sy = Float(dh) / Float(size.height)
            var out: [String: Any] = [
                "status": "ok",
                "photo": jpeg.base64EncodedString(),
                "dw": dw,
                "dh": dh,
                "fx": k.columns.0.x * sx,
                "fy": k.columns.1.y * sy,
                "cx": k.columns.2.x * sx,
                "cy": k.columns.2.y * sy,
                "up": up,
                "rot": rot,
            ]
            if let plane = plane { out["plane"] = plane }
            return out
        }

        // the depth map
        let map = depth.depthMap
        guard CVPixelBufferGetPixelFormatType(map) == kCVPixelFormatType_DepthFloat32 else { return nil }
        CVPixelBufferLockBaseAddress(map, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(map, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(map) else { return nil }
        let dw = CVPixelBufferGetWidth(map), dh = CVPixelBufferGetHeight(map)
        let stride = CVPixelBufferGetBytesPerRow(map)
        var mm = Data(count: dw * dh * 2)
        mm.withUnsafeMutableBytes { (out: UnsafeMutableRawBufferPointer) in
            for y in 0..<dh {
                let row = base.advanced(by: y * stride).assumingMemoryBound(to: Float32.self)
                for x in 0..<dw {
                    let v = row[x]
                    let m: UInt16 = v.isFinite && v > 0 ? UInt16(min(65535, (v * 1000).rounded())) : 0
                    out[(y * dw + x) * 2] = UInt8(m & 0xff)
                    out[(y * dw + x) * 2 + 1] = UInt8(m >> 8)
                }
            }
        }

        // how sure the sensor is of each distance: 0 low, 1 medium, 2 high
        var conf = Data()
        if let cmap = depth.confidenceMap,
            CVPixelBufferGetWidth(cmap) == dw, CVPixelBufferGetHeight(cmap) == dh
        {
            CVPixelBufferLockBaseAddress(cmap, .readOnly)
            defer { CVPixelBufferUnlockBaseAddress(cmap, .readOnly) }
            if let cbase = CVPixelBufferGetBaseAddress(cmap) {
                let cstride = CVPixelBufferGetBytesPerRow(cmap)
                conf = Data(count: dw * dh)
                conf.withUnsafeMutableBytes { (out: UnsafeMutableRawBufferPointer) in
                    for y in 0..<dh {
                        let row = cbase.advanced(by: y * cstride).assumingMemoryBound(to: UInt8.self)
                        for x in 0..<dw { out[y * dw + x] = row[x] }
                    }
                }
            }
        }

        // the camera's geometry, brought down from the photo's size to the depth map's
        let sx = Float(dw) / Float(size.width), sy = Float(dh) / Float(size.height)

        var out: [String: Any] = [
            "status": "ok",
            "photo": jpeg.base64EncodedString(),
            "dw": dw,
            "dh": dh,
            "depth": mm.base64EncodedString(),
            "fx": k.columns.0.x * sx,
            "fy": k.columns.1.y * sy,
            "cx": k.columns.2.x * sx,
            "cy": k.columns.2.y * sy,
            "up": up,
            "rot": rot,
        ]
        if !conf.isEmpty { out["conf"] = conf.base64EncodedString() }
        return out
    }
}
