import AVFAudio
import ExternalAccessory
import SwiftUI

@main
@MainActor
struct ChowChowApp: App {
    @Environment(\.scenePhase) private var scenePhase
    @State private var speaker = ChowChowSpeaker()
    @State private var camera = GlassesCamera()
    @State private var microphone = GlassesMicrophone()

    var body: some Scene {
        WindowGroup {
            Group {
                #if GLASSES_CHECK
                NavigationStack {
                    GlassesCheckView(camera: camera, microphone: microphone, speaker: speaker)
                        .navigationTitle("Glasses Test")
                        .navigationBarTitleDisplayMode(.inline)
                }
                .preferredColorScheme(.dark)
                #else
                CompanionView(camera: camera, microphone: microphone, speaker: speaker)
                #endif
            }
            .task { await camera.watchRegistration() }
            .task { await camera.watchDeviceAvailability() }
            .onAppear {
                EAAccessoryManager.shared().registerForLocalNotifications()
                camera.refreshBluetoothConnection()
            }
            .onReceive(NotificationCenter.default.publisher(for: .EAAccessoryDidConnect)) { _ in camera.refreshBluetoothConnection() }
            .onReceive(NotificationCenter.default.publisher(for: .EAAccessoryDidDisconnect)) { _ in camera.refreshBluetoothConnection() }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in camera.refreshBluetoothConnection() }
            .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)) { _ in
                microphone.routeChanged()
                speaker.stopIfGlassesOutputChanged()
            }
            .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)) { notification in
                if notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue { microphone.interrupt() }
            }
            .tint(Color(red: 0.69, green: 0.88, blue: 0.53))
            .onChange(of: scenePhase) { _, phase in
                guard phase == .background else { return }
                speaker.stop()
                camera.stopForBackground()
                microphone.stop()
            }
            .onOpenURL { url in Task { await camera.handleCallback(url) } }
        }
    }

}
