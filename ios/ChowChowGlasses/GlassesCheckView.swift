import AVFAudio
import ExternalAccessory
import MWDATCore
import SwiftUI

struct GlassesCheckView: View {
    let camera: GlassesCamera
    let microphone: GlassesMicrophone
    let speaker: ChowChowSpeaker
    @State private var photoPreview: GlassesCamera.CapturedPhoto?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                connectionPanel
                if camera.connected {
                    videoTest
                    Divider()
                    photoTest
                    Divider()
                    microphoneTest
                    Divider()
                    speakerTest
                }
            }
            .frame(maxWidth: 520, alignment: .leading)
            .padding(20)
            .frame(maxWidth: .infinity)
        }
        .onDisappear {
            camera.stop()
            microphone.stop()
            speaker.stop()
        }
        .onChange(of: camera.photo?.id) { _, _ in
            photoPreview = camera.photo
        }
        .sheet(item: $photoPreview) { photo in
            NavigationStack {
                Image(uiImage: photo.image)
                    .resizable()
                    .scaledToFit()
                    .padding()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(.black)
                    .accessibilityLabel("Captured glasses photo")
                    .navigationTitle("Glasses Photo")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Done") { photoPreview = nil }
                        }
                    }
            }
        }
    }

    private var connectionPanel: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label(camera.connected ? "Glasses Connected" : "Connect Your Glasses", systemImage: "eyeglasses")
                .font(.title3.weight(.semibold))
            connectionStatus("Bluetooth", value: camera.bluetoothName ?? "Disconnected")
            connectionStatus("Meta AI access", value: camera.registration == .registered ? "Granted" : "Setup required")
            if camera.connected {
                connectionStatus("Camera", value: camera.cameraDeviceAvailable ? "Detected" : "Waiting for glasses")
                if camera.wearingGlasses == false {
                    Text("Put on your glasses before using the camera.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                if camera.needsGlassesAppUpdate || camera.needsFirmwareUpdate {
                    Button(camera.needsFirmwareUpdate ? "Update Glasses Firmware" : "Update App on Glasses", systemImage: "arrow.down.circle") {
                        Task { await camera.updateGlassesApp() }
                    }
                    .buttonStyle(.bordered)
                }
            } else {
                Text("Pair or reconnect the glasses in Meta AI. Then grant Chow Chow access to begin testing.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                switch camera.registration {
                case .available where !camera.registering:
                    Button("Connect in Meta AI", systemImage: "link") {
                        Task { await camera.connect() }
                    }
                    .buttonStyle(.borderedProminent)
                case .available, .registering:
                    ProgressView("Connecting in Meta AI…")
                case .registered:
                    EmptyView()
                case .unavailable:
                    Text("Enable Developer Mode for the glasses in Meta AI.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                if let status = camera.status {
                    Text(status).font(.footnote).foregroundStyle(.orange)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(white: 0.12), in: RoundedRectangle(cornerRadius: 16))
    }

    private func connectionStatus(_ name: String, value: String) -> some View {
        LabeledContent(name) {
            Text(value).foregroundStyle(.secondary)
        }
        .font(.subheadline)
    }

    private var videoTest: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Video").font(.headline)
            ZStack {
                RoundedRectangle(cornerRadius: 16).fill(Color(white: 0.12))
                if let frame = camera.frame {
                    Image(uiImage: frame)
                        .resizable()
                        .scaledToFit()
                        .accessibilityLabel("Live camera from your glasses")
                } else {
                    Label(camera.isVideoSession ? camera.phase.title : "Video off", systemImage: "eyeglasses")
                        .foregroundStyle(.secondary)
                        .padding()
                }
            }
            .frame(height: camera.frame == nil ? 120 : 260)
            .clipShape(RoundedRectangle(cornerRadius: 16))

            controls

            if camera.videoFrames > 0 {
                Text("\(camera.videoFrames) glasses frames received")
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
            if let status = camera.status {
                Text(status)
                    .font(.footnote)
                    .foregroundStyle(.orange)
            }
        }
    }

    private var photoTest: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Photo").font(.headline)
            Button(camera.capturingPhoto ? "Taking Photo…" : "Take Photo", systemImage: "camera") {
                Task { await camera.takePhoto() }
            }
            .buttonStyle(.bordered)
            .disabled(!camera.canTakePhoto || microphone.running || microphone.starting || speaker.speaking)
            if let progress = camera.photoProgress {
                ProgressView("Receiving photo from your glasses", value: progress)
            }
            if let status = camera.photoStatus {
                Text(status).font(.footnote).foregroundStyle(.orange)
            }
            if let photo = camera.photo {
                Button("View Last Photo") { photoPreview = photo }
                    .font(.footnote)
            }
        }
    }

    private var microphoneTest: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Microphone").font(.headline)
            if microphone.running || microphone.starting {
                Button("Stop Microphone", systemImage: "stop", action: microphone.stop)
                    .buttonStyle(.bordered)
            } else {
                Button("Start Microphone", systemImage: "mic") {
                    Task { await microphone.start(knownNames: camera.knownGlassesNames) }
                }
                .buttonStyle(.bordered)
                .disabled(camera.phase != .idle || speaker.speaking)
            }
            if microphone.starting { ProgressView("Connecting microphone…") }
            if microphone.running {
                ProgressView(value: min(microphone.level * 3, 1))
                    .accessibilityLabel("Glasses microphone level")
            }
            if let inputName = microphone.inputName {
                Text("\(inputName) · \(microphone.buffersReceived) audio buffers received")
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
            if let status = microphone.status {
                Text(status).font(.footnote).foregroundStyle(.orange)
            }
            if camera.isVideoSession {
                Text("Stop live video to test the microphone or speakers.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var speakerTest: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Speakers").font(.headline)
            Button(speaker.speaking ? "Testing Speakers…" : "Test Glasses Speakers", systemImage: "speaker.wave.2") {
                speaker.testGlassesSpeakers(glassesNames: camera.knownGlassesNames)
            }
            .buttonStyle(.bordered)
            .disabled(camera.phase != .idle || microphone.running || microphone.starting || speaker.speaking)
            if let outputName = speaker.outputName {
                Text(outputName)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            if let message = speaker.errorMessage {
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(.orange)
            }
        }
    }

    @ViewBuilder private var controls: some View {
        if !camera.isVideoSession {
            Button("Start Live Video", systemImage: "video") {
                Task { await camera.start() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(camera.phase != .idle || microphone.running || microphone.starting || speaker.speaking)
        } else {
            Button("Stop Video", systemImage: "stop", action: camera.stop)
                .buttonStyle(.bordered)
                .disabled(camera.phase == .stopping)
        }
    }
}
