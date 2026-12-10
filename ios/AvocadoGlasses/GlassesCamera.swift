import ExternalAccessory
import Foundation
import MWDATCamera
import MWDATCore
import Observation
import UIKit

@MainActor
@Observable
final class GlassesCamera {
    struct CapturedPhoto: Identifiable {
        let id = UUID()
        let image: UIImage
    }

    enum Phase: Equatable {
        case idle, authorizing, connecting, waitingForVideo, live, paused, takingPhoto, stopping

        var title: String {
            switch self {
            case .idle: "Camera off"
            case .authorizing: "Checking camera permission…"
            case .connecting: "Connecting to your glasses…"
            case .waitingForVideo: "Waiting for video…"
            case .live: "Live from your glasses"
            case .paused: "Camera paused"
            case .takingPhoto: "Taking photo…"
            case .stopping: "Stopping the camera…"
            }
        }
    }

    private enum CameraUse { case video, photo }

    private(set) var phase = Phase.idle
    private(set) var registration = RegistrationState.unavailable
    private(set) var registering = false
    private(set) var frame: UIImage?
    private(set) var videoFrames = 0
    private(set) var photo: CapturedPhoto?
    private(set) var capturingPhoto = false
    private(set) var photoProgress: Double?
    private(set) var photoStatus: String?
    private(set) var status: String?
    private(set) var needsGlassesAppUpdate = false
    private(set) var needsFirmwareUpdate = false
    private(set) var bluetoothName: String?
    private(set) var cameraDeviceAvailable = false
    private(set) var wearingGlasses: Bool?
    private var cameraUse = CameraUse.video

    @ObservationIgnored private var wearables: (any WearablesInterface)?
    @ObservationIgnored private var deviceSelector: AutoDeviceSelector?
    @ObservationIgnored private var selectedDeviceListener: (any AnyListenerToken)?
    @ObservationIgnored private var session: DeviceSession?
    @ObservationIgnored private var camera: MWDATCamera.Camera?
    @ObservationIgnored private var sessionListeners: [any AnyListenerToken] = []
    @ObservationIgnored private var captureListeners: [any AnyListenerToken] = []
    @ObservationIgnored private var authorization: UUID?
    @ObservationIgnored private var cameraTimeout: Task<Void, Never>?
    @ObservationIgnored private var standalonePhotoRequested = false

    var knownGlassesNames: [String] {
        var names = [bluetoothName].compactMap { $0 }
        if let wearables {
            names.append(contentsOf: wearables.devices.compactMap { wearables.deviceForIdentifier($0)?.name })
        }
        return names
    }

    var connected: Bool { bluetoothName != nil && registration == .registered }
    var isVideoSession: Bool { cameraUse == .video && phase != .idle }
    var canTakePhoto: Bool { connected && !capturingPhoto && (phase == .idle || phase == .live) }

    init() {
        do {
            try Wearables.configure()
            let wearables = Wearables.shared
            self.wearables = wearables
            deviceSelector = AutoDeviceSelector(wearables: wearables)
            registration = wearables.registrationState
        } catch {
            status = error.localizedDescription
        }
    }

    func watchRegistration() async {
        guard let wearables else { return }
        for await state in wearables.registrationStateStream() {
            if state == .registered, registration != .registered {
                GlassesTestLog.event("Connected to Meta AI")
                status = nil
            }
            registration = state
            refreshBluetoothConnection()
            if state == .unavailable, phase != .idle { stop() }
        }
    }

    func watchDeviceAvailability() async {
        guard let deviceSelector else { return }
        defer { selectedDeviceListener = nil }
        for await deviceID in deviceSelector.activeDeviceStream() {
            cameraDeviceAvailable = deviceID != nil
            let device = deviceID.flatMap { wearables?.deviceForIdentifier($0) }
            wearingGlasses = device.map(\.donState).flatMap(Self.wearStatus)
            selectedDeviceListener = device?.addDeviceStateListener { [weak self] state in
                Task { @MainActor in
                    guard let self, self.deviceSelector?.activeDevice == deviceID else { return }
                    self.wearingGlasses = Self.wearStatus(state.donState)
                    self.refreshBluetoothConnection()
                }
            }
            refreshBluetoothConnection()
            GlassesTestLog.event(deviceID == nil ? "Meta camera device not yet available" : "Meta camera device available")
        }
    }

    func refreshBluetoothConnection() {
        let accessory = EAAccessoryManager.shared().connectedAccessories.first {
            $0.isConnected && $0.protocolStrings.contains("com.meta.ar.wearable")
        }
        let device = wearables?.devices.first(where: { wearables?.deviceForIdentifier($0)?.linkState == .connected })
        bluetoothName = accessory?.name ?? device.flatMap { wearables?.deviceForIdentifier($0)?.nameOrId() }
    }

    func connect() async {
        guard let wearables, registration == .available, !registering else { return }
        status = nil
        registering = true
        defer { registering = false }
        do {
            try await wearables.startRegistration()
        } catch {
            status = error.localizedDescription
        }
    }

    func handleCallback(_ url: URL) async {
        let settings = Bundle.main.object(forInfoDictionaryKey: "MWDAT") as? [String: Any]
        guard let wearables, let callback = settings?["AppLinkURLScheme"] as? String,
              url.scheme == URL(string: callback)?.scheme,
              URLComponents(url: url, resolvingAgainstBaseURL: false)?
                  .queryItems?.contains(where: { $0.name == "metaWearablesAction" }) == true else { return }
        do {
            _ = try await wearables.handleUrl(url)
        } catch {
            status = error.localizedDescription
        }
    }

    func updateGlassesApp() async {
        guard let wearables else { return }
        do {
            if needsFirmwareUpdate {
                try await wearables.openFirmwareUpdate()
            } else {
                try await wearables.openDATGlassesAppUpdate()
            }
        } catch {
            status = error.localizedDescription
        }
    }

    func start() async {
        await startSession(for: .video)
    }

    private func startSession(for use: CameraUse) async {
        guard let wearables, let deviceSelector, connected, phase == .idle else { return }
        let attempt = UUID()
        authorization = attempt
        defer {
            if authorization == attempt { authorization = nil }
        }
        cameraUse = use
        needsGlassesAppUpdate = false
        needsFirmwareUpdate = false
        if use == .photo {
            photoStatus = nil
            photoProgress = nil
            capturingPhoto = true
            standalonePhotoRequested = false
            GlassesTestLog.event("Preparing standalone photo session")
        } else {
            status = nil
            videoFrames = 0
        }
        phase = .authorizing
        do {
            var permission = try await wearables.checkPermissionStatus(.camera)
            guard authorization == attempt else { return }
            if permission != .granted {
                permission = try await wearables.requestPermission(.camera)
            }
            guard authorization == attempt else { return }
            guard permission == .granted else {
                fail("Allow camera access in Meta AI, then try again.")
                return
            }

            phase = .connecting
            GlassesTestLog.event("Glasses camera permission granted")
            for _ in 0..<16 where deviceSelector.activeDevice == nil {
                try await Task.sleep(for: .milliseconds(500))
                guard authorization == attempt else { return }
            }
            guard deviceSelector.activeDevice != nil else {
                handleSessionError(.noEligibleDevice)
                return
            }

            GlassesTestLog.event("Glasses wear state: \(wearingGlasses.map { $0 ? "worn" : "off face" } ?? "unknown")")
            let session = try wearables.createSession(deviceSelector: deviceSelector)
            self.session = session
            sessionListeners = [
                session.statePublisher.listen { [weak self, weak session] state in
                    Task { @MainActor in
                        guard let self, let session, self.session === session, session.state == state else { return }
                        self.sessionChanged(session, state: state)
                    }
                },
                session.errorPublisher.listen { [weak self, weak session] error in
                    Task { @MainActor in
                        guard let self, let session, self.session === session, self.phase != .stopping else { return }
                        self.handleSessionError(error)
                    }
                },
            ]
            do {
                try session.start()
                startCameraTimeout(after: .seconds(25), message: use == .photo
                    ? "The glasses didn’t open the photo session. Check that they are on and connected."
                    : "No video arrived. Make sure the glasses are on, unfolded, and connected in Meta AI.")
            } catch {
                clearSession()
                throw error
            }
        } catch {
            if authorization == attempt {
                if let error = error as? DeviceSessionError {
                    handleSessionError(error)
                } else {
                    fail(error.localizedDescription)
                }
            }
        }
    }

    func takePhoto() async {
        guard canTakePhoto else { return }
        if phase == .idle {
            await startSession(for: .photo)
            return
        }

        guard let stream = camera?.stream, stream.state == .streaming else {
            photoStatus = "The glasses camera paused. Try again when it resumes."
            return
        }
        photoStatus = nil
        capturingPhoto = true
        if !stream.capturePhoto(format: .jpeg) {
            capturingPhoto = false
            photoStatus = "The glasses couldn’t start the photo capture. Try again."
        }
    }

    func stop() {
        authorization = nil
        cameraTimeout?.cancel()
        cameraTimeout = nil
        frame = nil
        capturingPhoto = false
        photoProgress = nil
        guard let session, session.state != .stopped else {
            clearSession()
            return
        }
        if phase != .stopping {
            phase = .stopping
            if cameraUse == .photo { camera?.photo.stop() }
            session.stop()
        }
    }

    func stopForBackground() {
        // Permission requests can switch to Meta AI before a session exists.
        if session != nil { stop() }
    }

    private func sessionChanged(_ session: DeviceSession, state: DeviceSessionState) {
        if state == .stopped {
            if phase == .stopping {
                clearSession()
            } else {
                fail("The glasses disconnected. Try again when they reconnect.")
            }
            return
        }
        guard phase != .stopping else { return }
        if state == .started, camera == nil {
            GlassesTestLog.event("Meta camera session started")
            attachCamera(to: session)
        } else if state == .paused {
            frame = nil
            phase = .paused
        }
    }

    private func attachCamera(to session: DeviceSession) {
        do {
            let config = StreamConfiguration(
                videoCodec: .raw,
                resolution: .low,
                frameRate: 15
            )
            guard let camera = try session.addCamera(config: config) else {
                fail("The glasses camera is unavailable. Check that your glasses are on and unfolded.")
                return
            }
            self.camera = camera
            if cameraUse == .photo {
                startStandalonePhoto(camera.photo)
            } else {
                startStream(camera.stream)
            }
        } catch {
            handleSessionError(error)
        }
    }

    private func startStream(_ stream: MWDATCamera.Stream) {
        phase = .waitingForVideo
        captureListeners = [
            stream.videoFramePublisher.listen { [weak self, weak stream] videoFrame in
                Task { @MainActor in
                    guard let self, let stream, self.camera?.stream === stream,
                          self.phase != .stopping, self.session?.state == .started,
                          stream.state == .streaming, let image = videoFrame.makeUIImage() else { return }
                    self.frame = image
                    if self.videoFrames == 0 {
                        self.cameraTimeout?.cancel()
                        self.cameraTimeout = nil
                        GlassesTestLog.event("Glasses video frames received")
                    }
                    self.videoFrames += 1
                    self.phase = .live
                }
            },
            stream.statePublisher.listen { [weak self, weak stream] state in
                Task { @MainActor in
                    guard let self, let stream, self.camera?.stream === stream,
                          self.phase != .stopping, stream.state == state else { return }
                    switch state {
                    case .paused:
                        self.frame = nil
                        self.phase = .paused
                    case .stopping, .stopped:
                        self.fail("The live view ended. Start the camera again.")
                    case .starting, .waitingForDevice:
                        self.frame = nil
                        self.phase = .waitingForVideo
                    case .streaming:
                        break
                    }
                }
            },
            stream.photoDataPublisher.listen { [weak self, weak stream] photo in
                Task { @MainActor in
                    guard let self, let stream, self.camera?.stream === stream,
                          self.capturingPhoto else { return }
                    self.receivePhoto(photo.data)
                }
            },
            stream.errorPublisher.listen { [weak self, weak stream] error in
                Task { @MainActor in
                    guard let self, let stream, self.camera?.stream === stream, self.phase != .stopping else { return }
                    if error == .photoCaptureFailed {
                        self.capturingPhoto = false
                        self.photoStatus = "The glasses didn’t send a photo. Try again."
                    } else {
                        self.fail(error.localizedDescription)
                    }
                }
            },
        ]
        stream.start()
    }

    private func startStandalonePhoto(_ photo: MWDATCamera.Photo) {
        phase = .takingPhoto
        captureListeners = [
            photo.statePublisher.listen { [weak self, weak photo] state in
                Task { @MainActor in
                    guard let self, let photo, self.camera?.photo === photo,
                          state == .started, self.capturingPhoto, !self.standalonePhotoRequested else { return }
                    self.standalonePhotoRequested = true
                    self.startCameraTimeout(after: .seconds(90), message: "The glasses didn’t send the photo in time. Try again.")
                    GlassesTestLog.event("Standalone glasses photo requested")
                    photo.capturePhoto(resolution: .medium, quality: .medium)
                }
            },
            photo.photoDataPublisher.listen { [weak self, weak photo] capture in
                Task { @MainActor in
                    guard let self, let photo, self.camera?.photo === photo, self.capturingPhoto else { return }
                    self.receivePhoto(capture.imageData)
                    self.stop()
                }
            },
            photo.transferProgressPublisher.listen { [weak self, weak photo] progress in
                Task { @MainActor in
                    guard let self, let photo, self.camera?.photo === photo, self.capturingPhoto else { return }
                    self.photoProgress = min(max(progress.fraction, 0), 1)
                }
            },
            photo.errorPublisher.listen { [weak self, weak photo] error in
                Task { @MainActor in
                    guard let self, let photo, self.camera?.photo === photo, self.capturingPhoto else { return }
                    GlassesTestLog.event("Standalone photo error: \(error.localizedDescription)")
                    self.fail(error.localizedDescription)
                }
            },
        ]
        photo.start()
    }

    private func receivePhoto(_ data: Data) {
        capturingPhoto = false
        photoProgress = nil
        guard let image = UIImage(data: data) else {
            photoStatus = "The photo could not be opened. Try taking it again."
            return
        }
        photo = CapturedPhoto(image: image)
        GlassesTestLog.event("Photo received from glasses")
    }

    private func startCameraTimeout(after duration: Duration, message: String) {
        cameraTimeout?.cancel()
        cameraTimeout = Task { [weak self] in
            do { try await Task.sleep(for: duration) } catch { return }
            self?.fail(message)
        }
    }

    private func handleSessionError(_ error: DeviceSessionError) {
        if error == .dwaOutOfStuRange { return }
        needsGlassesAppUpdate = error == .datAppOnTheGlassesUpdateRequired
        if error == .noEligibleDevice, let wearables {
            let devices = wearables.devices.compactMap { wearables.deviceForIdentifier($0) }
            needsFirmwareUpdate = devices.contains { $0.compatibility() == .deviceUpdateRequired }
            let states = devices.map { "\($0.deviceType().rawValue): \($0.linkState), \($0.compatibility())" }
            GlassesTestLog.event("Meta camera selection unavailable (\(states.joined(separator: "; ")))")
            fail(needsFirmwareUpdate ? "Update the glasses firmware in Meta AI to use the camera."
                : "Meta AI hasn’t made the glasses camera available. Check that the glasses are on, unfolded, and connected in Meta AI.")
            return
        }
        GlassesTestLog.event("Meta camera session error: \(error.localizedDescription)")
        if error.localizedDescription == "Device unavailable" {
            fail(wearingGlasses == false ? "Put on your glasses and try again."
                : "The glasses declined the camera session. Power them off and on, wait for the Bluetooth connection, and try again.")
            return
        }
        fail(error.localizedDescription)
    }

    private static func wearStatus(_ state: DonState) -> Bool? {
        switch state {
        case .donned: true
        case .doffed: false
        case .unknown: nil
        }
    }

    private func fail(_ message: String) {
        if cameraUse == .photo {
            photoStatus = message
        } else {
            status = message
        }
        stop()
    }

    private func clearSession() {
        cameraTimeout?.cancel()
        cameraTimeout = nil
        sessionListeners = []
        captureListeners = []
        camera = nil
        session = nil
        frame = nil
        capturingPhoto = false
        photoProgress = nil
        phase = .idle
    }
}
