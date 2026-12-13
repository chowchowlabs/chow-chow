import AVFAudio
import SwiftUI
import WebKit

@MainActor
final class CompanionBrowser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private static let configuredHost: String? = {
        guard let host = Bundle.main.object(forInfoDictionaryKey: "ChowChowCompanionHost") as? String,
              host.range(of: #"^[a-zA-Z0-9.-]+$"#, options: .regularExpression) != nil,
              let url = URL(string: "https://" + host),
              url.host == host else { return nil }
        return host.lowercased()
    }()
    static let companion = configuredHost ?? "companion-demos.avocadolabs.org"
    static let entry = configuredHost.flatMap { URL(string: "https://" + $0 + "/patient/studio/") }
        ?? URL(string: "https://demos.avocadolabs.org/open/companion?path=%2Fpatient%2Fstudio%2F")!
    private let hosts = configuredHost.map { [$0] }
        ?? ["demos.avocadolabs.org", companion, "food-demos.avocadolabs.org", "video-demos.avocadolabs.org"]
    let web: WKWebView
    private let camera: GlassesCamera
    private let microphone: GlassesMicrophone
    private let speaker: ChowChowSpeaker
    private let dictation: GlassesDictation
    private var livePageReady = false
    private var sceneActive = false
    private var liveID: String?
    private var liveGlasses = false
    private var liveCapture: UUID?
    private var captureID: String?
    private var captureKind: String?
    private var enabled = false
    private var foreground = true
    private var captureMic: ChatMicrophone?
    private var pendingFiles: [ObjectIdentifier: URL] = [:]
    @Published private(set) var appearanceOverride: ColorScheme?
    @Published var loading = true
    @Published var loadError: String?
    @Published var status: String?
    @Published var download: SharedDownload?
    @Published var glassesSettingsOpen = false

    struct SharedDownload: Identifiable {
        let url: URL
        var id: URL { url }
    }

    init(camera: GlassesCamera, microphone: GlassesMicrophone, speaker: ChowChowSpeaker) {
        self.camera = camera
        self.microphone = microphone
        self.speaker = speaker
        dictation = GlassesDictation(microphone: microphone)
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        if let url = Bundle.main.url(forResource: "GlassesChat", withExtension: "js"),
           let source = try? String(contentsOf: url, encoding: .utf8) {
            let origin = "window.chowChowNativeOrigin = 'https://\(Self.companion)';\n"
            configuration.userContentController.addUserScript(WKUserScript(source: origin + source,
                injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient))
        }
        // Mirror an explicit Companion appearance for legible system icons. System mode follows iOS.
        configuration.userContentController.addUserScript(WKUserScript(source: """
            if (location.origin === 'https://\(Self.companion)') {
                const root = document.documentElement;
                const sync = () => window.webkit.messageHandlers.glasses.postMessage({
                    action: 'appearance', value: root.dataset.appearance || 'system'
                });
                new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-appearance'] });
                sync();
            }
            """, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient))
        web = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        let handler = ChatHandler()
        handler.browser = self
        configuration.userContentController.add(handler, contentWorld: .defaultClient, name: "glasses")
        let liveHandler = LiveHandler()
        liveHandler.browser = self
        configuration.userContentController.addScriptMessageHandler(liveHandler, contentWorld: .page, name: "avoLive")
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: Self.entry))
    }

    private var companionOpen: Bool {
        guard let url = web.url else { return false }
        return firstParty(url) && url.host == Self.companion
    }

    func configureCapture(glasses: Bool, foreground: Bool) {
        self.foreground = foreground
        if !foreground {
            endLive()
            cancelCapture()
            speaker.stop()
        } else if enabled && !glasses && captureMic != .automatic {
            if captureID != nil {
                dictation.cancel()
                if captureKind == "photo" { camera.stop() }
                deliver("", error: "Glasses disconnected.")
            }
            speaker.stop()
        }
        if enabled && !glasses { stopLiveCamera() }
        enabled = glasses
        configurePage()
        startPendingLiveShortcut()
    }

    private func configurePage() {
        guard companionOpen else { return }
        web.callAsyncJavaScript("window.glassesChat?.configure(value, active)", arguments: ["value": enabled, "active": foreground],
                                in: nil, in: .defaultClient, completionHandler: nil)
    }

    private func captureStatus(_ text: String, stage: String) {
        guard let id = captureID, companionOpen else { return }
        web.callAsyncJavaScript("window.glassesChat?.progress(id, stage, text)", arguments: ["id": id, "stage": stage, "text": text],
                                in: nil, in: .defaultClient, completionHandler: nil)
    }

    func updateLiveShortcut(sceneActive: Bool) {
        self.sceneActive = sceneActive
        if sceneActive && TalkToChowChowRequest.shared.pending { glassesSettingsOpen = false }
        startPendingLiveShortcut()
    }

    private func startPendingLiveShortcut() {
        guard sceneActive, foreground, !loading, livePageReady, companionOpen,
              TalkToChowChowRequest.shared.pending else { return }
        TalkToChowChowRequest.shared.pending = false
        web.callAsyncJavaScript("""
            if (location.origin !== origin) return false;
            return window.avocadoLive?.start() ?? false;
            """, arguments: ["origin": "https://" + Self.companion], in: nil, in: .page) { [weak self] result in
            if (try? result.get() as? Bool) != true {
                self?.status = "Open Chow Chow and tap the waveform to start Live."
            }
        }
    }

    private struct LiveError: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    private func endLive() {
        guard liveID != nil else { return }
        liveID = nil
        stopLiveCamera()
        liveGlasses = false
        try? AVAudioSession.sharedInstance().setPreferredInput(nil)
    }

    private func stopLiveCamera() {
        if liveCapture != nil { camera.stop() }
        liveCapture = nil
    }

    fileprivate func live(_ message: WKScriptMessage) async throws -> String? {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "https", origin.host == Self.companion,
              [0, 443].contains(origin.port), companionOpen, let body = message.body as? [String:String] else { throw LiveError("Open Chow Chow to start Live.") }
        if body["action"] == "ready" {
            livePageReady = true
            startPendingLiveShortcut()
            return nil
        }
        guard let id = body["id"], UUID(uuidString: id) != nil else { throw LiveError("Open Chow Chow to start Live.") }
        if body["action"] == "stop" {
            if liveID == id { endLive() }
            return nil
        }
        guard foreground, UIApplication.shared.applicationState != .background else { throw LiveError("Finish the current capture first.") }
        let session = AVAudioSession.sharedInstance()
        if body["action"] == "startVoice" {
            guard liveID == nil, captureID == nil, !glassesSettingsOpen, download == nil,
                  camera.phase == .idle, !microphone.running else {
                throw LiveError("Finish the current capture first.")
            }
            liveID = id
            speaker.stop()
            do {
                try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetoothHFP,.defaultToSpeaker])
                try session.setActive(true)
                let glasses = session.availableInputs?.first { $0.portType == .bluetoothHFP &&
                    GlassesAudioRoute.matches($0.portName, knownNames: camera.knownGlassesNames) }
                try session.setPreferredInput(glasses ?? session.availableInputs?.first { $0.portType == .builtInMic })
                camera.refreshBluetoothConnection()
                liveGlasses = enabled && camera.connected
                guard liveID == id else { throw LiveError("Live ended.") }
                return liveGlasses ? "glasses" : "phone"
            } catch { if liveID == id { endLive() }; throw error }
        }
        guard liveID == id else { throw LiveError("Live ended. Tap the waveform to restart.") }
        if body["action"] == "route", let port = session.currentRoute.inputs.first {
            return GlassesAudioRoute.micLabel(for:port, knownNames:camera.knownGlassesNames)
        }
        if body["action"] == "cameraOff" { stopLiveCamera(); return nil }
        guard liveGlasses, enabled, camera.connected else { throw LiveError("Glasses camera disconnected.") }
        if body["action"] == "cameraOn" {
            guard liveCapture == nil, camera.phase == .idle else { throw LiveError("Glasses camera busy. Try again.") }
            let attempt = UUID()
            liveCapture = attempt
            await camera.start()
            guard liveID == id, liveCapture == attempt, camera.phase != .idle else {
                throw LiveError(camera.status ?? "Glasses camera unavailable.")
            }
            return nil
        }
        var image: UIImage?
        var width: CGFloat = 512
        switch body["action"] {
        case "photo":
            guard liveCapture == nil, camera.phase == .idle, camera.canTakePhoto else { throw LiveError("Wait for the glasses camera and try again.") }
            let attempt = UUID()
            liveCapture = attempt
            defer { if liveCapture == attempt { stopLiveCamera() } }
            let previous = camera.photo?.id
            await camera.takePhoto()
            for _ in 0..<900 {
                guard liveCapture == attempt, liveID == id else { throw LiveError("Live ended.") }
                if let photo = camera.photo, photo.id != previous { image = photo.image; break }
                if let error = camera.photoStatus { throw LiveError(error) }
                try await Task.sleep(for:.milliseconds(100))
            }
            guard image != nil else { throw LiveError("The glasses photo timed out.") }
            width = 1280
        case "frame":
            if camera.phase == .idle { throw LiveError(camera.status ?? "Glasses camera disconnected.") }
            image = camera.frame
        default: return nil
        }
        guard let image else { return nil }
        let scale = min(1, width / max(image.size.width, image.size.height))
        let size = CGSize(width:image.size.width * scale,height:image.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let jpeg = UIGraphicsImageRenderer(size:size, format:format).jpegData(withCompressionQuality:0.75) { _ in
            image.draw(in:CGRect(origin:.zero,size:size))
        }
        return "data:image/jpeg;base64," + jpeg.base64EncodedString()
    }

    func retry() { web.load(URLRequest(url: Self.entry)) }

    private func firstParty(_ url: URL) -> Bool {
        url.scheme == "https" && hosts.contains(url.host ?? "") && (url.port == nil || url.port == 443)
            && url.user == nil && url.password == nil
    }

    fileprivate func receive(_ message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "https", origin.host == Self.companion,
              [0, 443].contains(origin.port), companionOpen, let body = message.body as? [String: String],
              let action = body["action"] else { return }
        if action == "appearance" {
            switch body["value"] {
            case "dark": appearanceOverride = .dark
            case "light": appearanceOverride = .light
            default: appearanceOverride = nil
            }
            return
        }
        if action == "ready" { configurePage(); return }
        guard liveID == nil else { return }
        if action == "settings" { glassesSettingsOpen = true; return }
        guard foreground, UIApplication.shared.applicationState != .background else { return }
        if action == "reply", enabled, camera.connected, let text = body["text"], captureID == nil {
            speaker.speak(String(text.prefix(12000)), glassesNames: camera.knownGlassesNames)
            status = speaker.errorMessage
            return
        }
        guard let id = body["id"], UUID(uuidString: id) != nil else { return }
        if action == "finish", captureID == id { dictation.finish(); return }
        if action == "cancel", captureID == id { cancelCapture(); return }
        guard captureID == nil, action == "voice" || action == "photo" else { return }
        captureID = id
        captureKind = action
        captureMic = action == "voice" ? ChatMicrophone(rawValue: body["source"] ?? "") : nil
        guard captureMic == .automatic || (enabled && camera.connected) else {
            deliver("", error: "Glasses disconnected.")
            return
        }
        speaker.stop()
        if action == "photo" {
            guard camera.canTakePhoto else {
                deliver("", error: "The glasses camera is busy. Try again when it’s ready.")
                return
            }
            captureStatus("Taking a photo…", stage: "starting")
            Task { [weak self] in
                guard let self, self.captureID == id else { return }
                await self.camera.takePhoto()
                self.cameraUpdated()
            }
        } else {
            captureStatus("Opening microphone…", stage: "starting")
            Task { [weak self] in
                guard let self, self.captureID == id else { return }
                await self.dictation.start(names: self.camera.knownGlassesNames, selection: self.captureMic ?? .glasses, onTranscribing: { [weak self] in
                    self?.captureStatus("Transcribing on iPhone…", stage: "transcribing")
                }) { [weak self] text, error in
                    guard let self, self.captureID == id else { return }
                    self.deliver(text, error: error)
                }
                guard self.captureID == id, self.microphone.running else { return }
                self.captureStatus(self.microphone.inputLabel ?? "Microphone", stage: "listening")
                while self.captureID == id && self.microphone.running {
                    _ = try? await self.web.callAsyncJavaScript("window.glassesChat?.level(id, level); return null",
                        arguments: ["id": id, "level": self.microphone.level], in: nil, in: .defaultClient)
                    try? await Task.sleep(for: .milliseconds(90))
                }
            }
        }
    }

    func photoReceived() {
        guard captureKind == "photo", let image = camera.photo?.image else { return }
        guard let jpeg = image.jpegData(compressionQuality: 0.85) else {
            deliver("", error: "The glasses photo couldn’t be opened.")
            return
        }
        deliver(jpeg.base64EncodedString(), error: nil)
    }

    func cameraUpdated() {
        if captureKind == "photo", let error = camera.photoStatus { deliver("", error: error) }
    }

    func microphoneFailed() {
        if captureKind == "voice", let error = microphone.status { dictation.cancel(); deliver("", error: error) }
    }

    private func deliver(_ value: String, error: String?) {
        guard let id = captureID, let kind = captureKind else { return }
        captureID = nil
        captureKind = nil
        captureMic = nil
        guard companionOpen else { return }
        web.callAsyncJavaScript("return window.glassesChat?.complete(id, kind, value, error)",
            arguments: ["id": id, "kind": kind, "value": value, "error": error ?? ""], in: nil, in: .defaultClient, completionHandler: nil)
    }

    func cancelCapture() {
        let kind = captureKind
        captureMic = nil
        captureID = nil
        captureKind = nil
        dictation.cancel()
        if kind == "photo" { camera.stop() }
        status = nil
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        livePageReady = false
        endLive()
        cancelCapture()
        speaker.stop()
        appearanceOverride = nil
        loading = true
        loadError = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loading = false
        configurePage()
        startPendingLiveShortcut()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        loading = false
        loadError = error.localizedDescription
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        self.webView(webView, didFailProvisionalNavigation: navigation, withError: error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        livePageReady = false
        endLive()
        cancelCapture()
        loading = false
        loadError = "The Companion page closed. Reopen it to continue."
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if action.shouldPerformDownload, companionOpen, action.sourceFrame.isMainFrame,
           firstParty(url) || ["data", "blob"].contains(url.scheme ?? "") { return .download }
        if action.targetFrame?.isMainFrame == false { return .allow }
        if firstParty(url) { return .allow }
        if action.navigationType == .linkActivated, ["https", "http", "mailto", "tel"].contains(url.scheme ?? "") {
            await UIApplication.shared.open(url)
        }
        return .cancel
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if navigationAction.targetFrame == nil, let url = navigationAction.request.url, firstParty(url) {
            webView.load(navigationAction.request)
        }
        return nil
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        do { try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true) }
        catch { status = "Couldn’t prepare the download."; return nil }
        let name = (suggestedFilename as NSString).lastPathComponent
        let url = dir.appendingPathComponent(["", "/", ".", ".."].contains(name) ? "Attachment" : name)
        pendingFiles[ObjectIdentifier(download)] = url
        return url
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let url = pendingFiles.removeValue(forKey: ObjectIdentifier(download)) { self.download = SharedDownload(url: url) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let url = pendingFiles.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        status = "Download failed. Try again."
    }
}

@MainActor
private final class ChatHandler: NSObject, WKScriptMessageHandler {
    weak var browser: CompanionBrowser?
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        browser?.receive(message)
    }
}

@MainActor
private final class LiveHandler: NSObject, WKScriptMessageHandlerWithReply {
    weak var browser: CompanionBrowser?
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        Task { @MainActor in
            do { replyHandler(try await browser?.live(message), nil) }
            catch { replyHandler(nil, error.localizedDescription) }
        }
    }
}
