import AVFAudio
import Foundation
import Observation

enum ChatMicrophone: String {
    case automatic, glasses
}

enum GlassesAudioRoute {
    static func micLabel(for port: AVAudioSessionPortDescription, knownNames: [String]) -> String {
        if port.portType == .builtInMic { return "iPhone mic" }
        if matches(port.portName, knownNames: knownNames) { return "Glasses mic" }
        let name = port.portName
        return name.localizedCaseInsensitiveContains("microphone") || name.lowercased().hasSuffix("mic")
            ? name : name + " mic"
    }

    static func matches(_ portName: String, knownNames: [String]) -> Bool {
        let brands = ["Ray-Ban", "Ray Ban", "RB Meta", "Oakley Meta", "Meta Glasses", "Meta AI Glasses"]
        return knownNames.contains { !$0.isEmpty && portName.caseInsensitiveCompare($0) == .orderedSame }
            || brands.contains { portName.localizedCaseInsensitiveContains($0) }
    }
}

enum GlassesTestLog {
    static func event(_ message: String) {
        #if DEBUG
        FileHandle.standardOutput.write(Data("Chow Chow glasses test: \(message)\n".utf8))
        #endif
    }
}

@MainActor
@Observable
final class GlassesMicrophone {
    private(set) var running = false
    private(set) var starting = false
    private(set) var level = 0.0
    private(set) var buffersReceived = 0
    private(set) var inputName: String?
    private(set) var inputLabel: String?
    private(set) var status: String?

    @ObservationIgnored private let session = AVAudioSession.sharedInstance()
    @ObservationIgnored private var engine: AVAudioEngine?
    @ObservationIgnored private var activeAttempt: UUID?
    @ObservationIgnored private var ownsAudioSession = false
    @ObservationIgnored private var hasHeardSound = false

    @ObservationIgnored private var recordingInputID: String?
    @ObservationIgnored private var finishOnRouteChange: (() -> Void)?

    func start(knownNames: [String], selection: ChatMicrophone = .glasses, onRouteChange: (() -> Void)? = nil,
               receive: (@Sendable (AVAudioPCMBuffer) -> Void)? = nil) async {
        guard !running, !starting else { return }
        let attempt = UUID()
        activeAttempt = attempt
        starting = true
        status = nil
        inputName = nil
        inputLabel = nil
        buffersReceived = 0
        hasHeardSound = false

        let allowed = await AVAudioApplication.requestRecordPermission()
        guard activeAttempt == attempt else { return }
        guard allowed else {
            fail("Allow Chow Chow to use the microphone in iPhone Settings, then try again.")
            return
        }

        do {
            try session.setCategory(.playAndRecord, mode: selection == .glasses ? .voiceChat : .default, options: .allowBluetoothHFP)
            try session.setActive(true)
            ownsAudioSession = true

            if selection == .automatic { try session.setPreferredInput(nil) }
            var candidate = selectedInput(knownNames: knownNames, selection: selection)
            for _ in 0..<15 where candidate == nil {
                try await Task.sleep(for: .milliseconds(200))
                guard activeAttempt == attempt else { return }
                candidate = selectedInput(knownNames: knownNames, selection: selection)
            }
            guard let device = candidate else {
                fail(selection == .automatic ? "No microphone is available." : "The glasses microphone is unavailable. Connect the glasses in Bluetooth settings and try again.")
                return
            }
            if selection == .glasses { try session.setPreferredInput(device) }
            let inputID = device.uid

            for _ in 0..<20 where !routeUsesInput(inputID) {
                try await Task.sleep(for: .milliseconds(100))
                guard activeAttempt == attempt else { return }
            }
            guard let activePort = session.currentRoute.inputs.first(where: { $0.uid == inputID }) else {
                fail("Couldn’t switch to the selected microphone.")
                return
            }

            let engine = AVAudioEngine()
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else {
                fail("The microphone didn’t provide an audio format. Try again.")
                return
            }
            input.installTap(onBus: 0, bufferSize: 1024, format: nil) { @Sendable [weak self] buffer, _ in
                if let receive, AVAudioSession.sharedInstance().currentRoute.inputs.contains(where: { $0.uid == inputID }) {
                    receive(buffer)
                }
                let peak = Self.peak(in: buffer)
                Task { @MainActor in
                    guard let self, self.activeAttempt == attempt else { return }
                    guard self.routeUsesInput(inputID) else {
                        self.routeChanged()
                        return
                    }
                    if selection == .glasses, self.buffersReceived == 0 { GlassesTestLog.event("Glasses microphone buffers received") }
                    if selection == .glasses, peak > 0.025, !self.hasHeardSound {
                        self.hasHeardSound = true
                        GlassesTestLog.event("Glasses microphone picked up sound")
                    }
                    self.buffersReceived += 1
                    self.level = peak
                }
            }
            self.engine = engine
            try engine.start()
            recordingInputID = inputID
            finishOnRouteChange = onRouteChange
            inputName = activePort.portName
            inputLabel = GlassesAudioRoute.micLabel(for: activePort, knownNames: knownNames)
            starting = false
            running = true
        } catch {
            if activeAttempt == attempt { fail(error.localizedDescription) }
        }
    }

    func routeChanged() {
        guard running, let recordingInputID, !routeUsesInput(recordingInputID) else { return }
        if let finishOnRouteChange { finishOnRouteChange() }
        else { fail("The selected microphone disconnected.") }
    }

    func interrupt() {
        if running || starting { fail("Recording was interrupted. Tap the mic to try again.") }
    }

    func stop() {
        activeAttempt = nil
        recordingInputID = nil
        finishOnRouteChange = nil
        if let engine {
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            self.engine = nil
        }
        if ownsAudioSession {
            try? session.setPreferredInput(nil)
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            ownsAudioSession = false
        }
        level = 0
        running = false
        starting = false
    }

    private func routeUsesInput(_ inputID: String) -> Bool {
        session.currentRoute.inputs.contains { $0.uid == inputID }
    }

    private func selectedInput(knownNames: [String], selection: ChatMicrophone) -> AVAudioSessionPortDescription? {
        if selection == .automatic { return session.currentRoute.inputs.first }
        return session.availableInputs?.first {
            $0.portType == .bluetoothHFP && GlassesAudioRoute.matches($0.portName, knownNames: knownNames)
        }
    }

    private func fail(_ message: String) {
        status = message
        stop()
    }

    nonisolated private static func peak(in buffer: AVAudioPCMBuffer) -> Double {
        guard let samples = buffer.floatChannelData?[0] else { return 0 }
        let stride = buffer.stride
        var peak = 0.0
        for index in 0..<Int(buffer.frameLength) {
            peak = max(peak, abs(Double(samples[index * stride])))
        }
        return min(peak, 1)
    }
}
