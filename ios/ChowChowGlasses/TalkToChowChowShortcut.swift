import AppIntents
import SwiftUI

struct TalkToChowChowIntent: AppIntent {
    static let title: LocalizedStringResource = "Talk to Chow Chow"
    static let description = IntentDescription("Start a live voice conversation with Chow Chow.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        TalkToChowChowRequest.shared.pending = true
        return .result()
    }
}

struct ChowChowShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: TalkToChowChowIntent(), phrases: ["Talk to \(.applicationName)"],
                    shortTitle: "Talk to Chow Chow", systemImageName: "waveform")
    }
}

@MainActor @Observable
final class TalkToChowChowRequest {
    static let shared = TalkToChowChowRequest()
    var pending = false
}
