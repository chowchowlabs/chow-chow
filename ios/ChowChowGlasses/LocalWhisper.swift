import AVFAudio
import Foundation
import whisper

enum DictationError: String, LocalizedError {
    case noAudio = "No audio arrived from the microphone."
    case quiet = "No speech detected."
    case format = "The microphone format changed. Try again."
    case model = "The Whisper model couldn’t be opened."
    case inference = "Whisper couldn’t transcribe this recording."
    var errorDescription: String? { rawValue }
}

enum LocalWhisper {
    // Whisper expects mono Float32 PCM at 16 kHz, regardless of the Bluetooth route.
    static func transcribe(_ raw: [Float], sampleRate: Double,
                           modelURL: URL? = Bundle.main.url(forResource: "ggml-base-q5_1", withExtension: "bin")) throws -> String {
        try Task.checkCancellation()
        guard !raw.isEmpty, sampleRate > 0 else { throw DictationError.noAudio }
        guard raw.count >= Int(sampleRate * 0.18), raw.contains(where: { abs($0) > 0.003 }) else { throw DictationError.quiet }
        guard let source = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1),
              let target = AVAudioFormat(standardFormatWithSampleRate: 16000, channels: 1),
              let input = AVAudioPCMBuffer(pcmFormat: source, frameCapacity: AVAudioFrameCount(raw.count)),
              let channel = input.floatChannelData?[0],
              let converter = AVAudioConverter(from: source, to: target),
              let output = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: AVAudioFrameCount(ceil(Double(raw.count) * 16000 / sampleRate)) + 64)
        else { throw DictationError.format }
        input.frameLength = input.frameCapacity
        raw.withUnsafeBufferPointer { channel.update(from: $0.baseAddress!, count: $0.count) }
        var conversionError: NSError?
        var supplied = false
        let converted = converter.convert(to: output, error: &conversionError) { _, state in
            if supplied { state.pointee = .endOfStream; return nil }
            supplied = true
            state.pointee = .haveData
            return input
        }
        guard converted != .error, output.frameLength > 0, let audio = output.floatChannelData?[0] else { throw DictationError.format }
        guard let model = modelURL else { throw DictationError.model }
        var options = whisper_context_default_params()
        #if targetEnvironment(simulator)
        options.use_gpu = false
        #endif
        guard let context = whisper_init_from_file_with_params(model.path, options) else { throw DictationError.model }
        defer { whisper_free(context) }
        var params = whisper_full_default_params(WHISPER_SAMPLING_GREEDY)
        params.n_threads = Int32(min(4, ProcessInfo.processInfo.activeProcessorCount))
        params.no_context = true
        params.no_timestamps = true
        params.print_progress = false
        params.print_realtime = false
        params.print_timestamps = false
        params.suppress_nst = true
        params.abort_callback = { _ in Task.isCancelled }
        params.translate = false
        params.language = nil  // Detect the spoken language.
        try Task.checkCancellation()
        guard whisper_full(context, params, audio, Int32(output.frameLength)) == 0 else { throw DictationError.inference }
        try Task.checkCancellation()
        var text = ""
        for index in 0..<whisper_full_n_segments(context) {
            guard whisper_full_get_segment_no_speech_prob(context, index) < 0.7,
                  let words = whisper_full_get_segment_text(context, index) else { continue }
            text += String(cString: words)
        }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw DictationError.quiet }
        return trimmed
    }
}
