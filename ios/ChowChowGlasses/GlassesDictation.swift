import AVFAudio
import Foundation

// Each recording owns its buffer. The tap and the Finish action can run on different threads.
private final class VoiceClip: @unchecked Sendable {
    private let lock = NSLock()
    private var samples: [Float] = []
    private var rate = 0.0
    private var changedFormat = false

    func append(_ buffer: AVAudioPCMBuffer) {
        guard let channel = buffer.floatChannelData?[0] else { return }
        lock.lock()
        defer { lock.unlock() }
        if rate == 0 { rate = buffer.format.sampleRate }
        guard rate == buffer.format.sampleRate else { changedFormat = true; return }
        let count = min(Int(buffer.frameLength), Int(rate * 60) - samples.count)
        guard count > 0 else { return }
        if buffer.stride == 1 {
            samples.append(contentsOf: UnsafeBufferPointer(start: channel, count: count))
        } else {
            for i in 0..<count { samples.append(channel[i * buffer.stride]) }
        }
    }

    func snapshot() -> ([Float], Double, Bool) {
        lock.lock()
        defer { lock.unlock() }
        return (samples, rate, changedFormat)
    }
}

@MainActor
final class GlassesDictation {
    private let microphone: GlassesMicrophone
    private var token: UUID?
    private var clip: VoiceClip?
    private var limit: Task<Void, Never>?
    private var inference: Task<String, Error>?
    private var completion: ((String, String?) -> Void)?
    private var onTranscribing: (() -> Void)?

    init(microphone: GlassesMicrophone) { self.microphone = microphone }

    func start(names: [String], selection: ChatMicrophone, onTranscribing: @escaping () -> Void,
               completion: @escaping (String, String?) -> Void) async {
        cancel()
        let attempt = UUID()
        let buffer = VoiceClip()
        token = attempt
        clip = buffer
        self.onTranscribing = onTranscribing
        self.completion = completion
        await microphone.start(knownNames: names, selection: selection, onRouteChange: { [weak self] in
            self?.finish()
        }) { buffer.append($0) }
        guard token == attempt else { return }
        guard microphone.running else { end("", microphone.status ?? "The microphone is unavailable."); return }
        limit = Task {
            do { try await Task.sleep(for: .seconds(60)) } catch { return }
            if self.token == attempt { self.finish() }
        }
    }

    func finish() {
        guard let token, let clip, microphone.running, inference == nil else { return }
        limit?.cancel()
        microphone.stop()
        onTranscribing?()
        let work = Task.detached(priority: .userInitiated) {
            let (audio, rate, changed) = clip.snapshot()
            if changed { throw DictationError.format }
            return try LocalWhisper.transcribe(audio, sampleRate: rate)
        }
        inference = work
        Task {
            let result = await work.result
            guard self.token == token else { return }
            switch result {
            case .success(let text): self.end(text, nil)
            case .failure(let error): self.end("", error.localizedDescription)
            }
        }
    }

    func cancel() {
        guard token != nil else { return }
        token = nil
        limit?.cancel()
        inference?.cancel()
        limit = nil
        inference = nil
        microphone.stop()
        clip = nil
        completion = nil
        onTranscribing = nil
    }

    private func end(_ text: String, _ error: String?) {
        let deliver = completion
        cancel()
        deliver?(text, error)
    }
}
