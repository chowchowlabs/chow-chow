import SwiftUI
import WebKit

struct CompanionView: View {
    let camera: GlassesCamera
    let microphone: GlassesMicrophone
    let speaker: ChowChowSpeaker
    @StateObject private var browser: CompanionBrowser
    @State private var pageBackground = UIColor.systemBackground

    @AppStorage("glassesInChat") private var useGlasses = true
    @Environment(\.scenePhase) private var scenePhase

    init(camera: GlassesCamera, microphone: GlassesMicrophone, speaker: ChowChowSpeaker) {
        self.camera = camera
        self.microphone = microphone
        self.speaker = speaker
        _browser = StateObject(wrappedValue: CompanionBrowser(camera: camera, microphone: microphone, speaker: speaker))
    }

    private var glassesActive: Bool { camera.connected && useGlasses }
    private var chatActive: Bool { !browser.glassesSettingsOpen && scenePhase != .background }

    var body: some View {
        VStack(spacing: 0) {
            if let status = browser.status {
                HStack {
                    Text(status).font(.footnote)
                    Spacer()
                    Button("Dismiss") { browser.status = nil }.font(.footnote)
                }.padding(.horizontal).padding(.vertical, 5)
            }
            ZStack(alignment: .top) {
                WebContent(web: browser.web)
                if let error = browser.loadError {
                    ContentUnavailableView {
                        Label("Companion couldn’t connect", systemImage: "wifi.exclamationmark")
                    } description: { Text(error) } actions: {
                        Button("Try Again", action: browser.retry)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(.background)
                } else if browser.loading {
                    ProgressView()
                        .progressViewStyle(.linear)
                        .accessibilityLabel("Loading page")
                        .allowsHitTesting(false)
                }
            }
        }
        .background {
            Color(uiColor: browser.loadError == nil ? pageBackground : .systemBackground)
                .ignoresSafeArea(.container)
        }
        .onReceive(browser.web.publisher(for: \.underPageBackgroundColor)) { pageBackground = $0 }
        .preferredColorScheme(browser.appearanceOverride)
        .tint(.accentColor)
        .onChange(of: [glassesActive, chatActive], initial: true) { _, _ in
            // Meta AI may open briefly to authorize the first still.
            if scenePhase == .background, camera.phase == .authorizing, camera.capturingPhoto { return }
            browser.configureCapture(glasses: glassesActive, foreground: chatActive)
        }
        .onChange(of: [scenePhase == .active, TalkToChowChowRequest.shared.pending], initial: true) { _, _ in
            browser.updateLiveShortcut(sceneActive: scenePhase == .active)
        }
        .onChange(of: camera.photo?.id) { _, _ in browser.photoReceived() }
        .onChange(of: camera.photoStatus) { _, _ in browser.cameraUpdated() }
        .onChange(of: microphone.status) { _, _ in browser.microphoneFailed() }
        .onChange(of: speaker.errorMessage) { _, message in
            if glassesActive, let message { browser.status = message }
        }
        .sheet(isPresented: $browser.glassesSettingsOpen) {
            NavigationStack {
                VStack(spacing: 0) {
                    Toggle("Use glasses for Chow Chow chat", isOn: $useGlasses)
                        .padding(.horizontal, 20).padding(.vertical, 12)
                    GlassesCheckView(camera: camera, microphone: microphone, speaker: speaker)
                }
                .navigationTitle("Meta glasses")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { browser.glassesSettingsOpen = false } } }
            }.preferredColorScheme(.dark)
        }
        .sheet(item: $browser.download) { item in
            ShareDownload(url: item.url)
        }
    }
}

private struct WebContent: UIViewRepresentable {
    let web: WKWebView
    func makeUIView(context: Context) -> WKWebView { web }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

private struct ShareDownload: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController {
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        return sheet
    }
    func updateUIViewController(_ view: UIActivityViewController, context: Context) {}
}
