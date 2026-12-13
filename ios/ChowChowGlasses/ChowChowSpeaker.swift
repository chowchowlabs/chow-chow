import AVFAudio
import Foundation
import Observation

@MainActor
@Observable
final class ChowChowSpeaker: NSObject, AVSpeechSynthesizerDelegate {
    private(set) var speaking = false
    private(set) var outputName: String?
    private(set) var errorMessage: String?

    @ObservationIgnored private let synthesizer = AVSpeechSynthesizer()
    @ObservationIgnored private let audioSession = AVAudioSession.sharedInstance()
    @ObservationIgnored private var ownsPlaybackSession = false
    @ObservationIgnored private var glassesOutputID: String?

    override init() {
        super.init()
        synthesizer.usesApplicationAudioSession = true
        synthesizer.delegate = self
    }

    func testGlassesSpeakers(glassesNames: [String]) {
        speak("Hi, I’m Chow Chow.", glassesNames: glassesNames)
    }

    func speak(_ text: String, glassesNames: [String]) {
        guard !speaking, !text.isEmpty else { return }
        errorMessage = nil
        outputName = nil

        do {
            try audioSession.setCategory(.playback, mode: .spokenAudio, options: [.mixWithOthers])
            try audioSession.setActive(true)
            ownsPlaybackSession = true

            let outputs = audioSession.currentRoute.outputs
            guard let output = outputs.first(where: {
                [.bluetoothA2DP, .bluetoothLE, .bluetoothHFP].contains($0.portType)
                    && GlassesAudioRoute.matches($0.portName, knownNames: glassesNames)
            }) else {
                errorMessage = "Choose your glasses as the audio output in Control Center, then try again."
                finishPlayback()
                return
            }
            outputName = output.portName
            glassesOutputID = output.uid
            GlassesTestLog.event("Glasses speaker route selected")

            let greeting = AVSpeechUtterance(string: text)
            greeting.voice = AVSpeechSynthesisVoice(language: "en-US")
            speaking = true
            synthesizer.speak(greeting)
        } catch {
            errorMessage = error.localizedDescription
            finishPlayback()
        }
    }

    func stop() {
        if speaking, synthesizer.stopSpeaking(at: .immediate) { return }
        finishPlayback()
    }

    func stopIfGlassesOutputChanged() {
        guard let glassesOutputID, !audioSession.currentRoute.outputs.contains(where: { $0.uid == glassesOutputID }) else { return }
        errorMessage = "The glasses audio output changed. Select the glasses and try again."
        stop()
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor [weak self] in
            guard let self else { return }
            if let outputID = self.glassesOutputID,
               self.audioSession.currentRoute.outputs.contains(where: { $0.uid == outputID }) {
                GlassesTestLog.event("Chow Chow finished speaking with the glasses output selected")
            }
            self.finishPlayback()
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor [weak self] in self?.finishPlayback() }
    }

    private func finishPlayback() {
        speaking = false
        glassesOutputID = nil
        if ownsPlaybackSession {
            try? audioSession.setActive(false, options: .notifyOthersOnDeactivation)
            ownsPlaybackSession = false
        }
    }
}
