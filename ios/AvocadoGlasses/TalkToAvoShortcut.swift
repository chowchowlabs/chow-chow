import AppIntents
import SwiftUI

struct TalkToAvoIntent: AppIntent {
    static let title: LocalizedStringResource = "Talk to Avo"
    static let description = IntentDescription("Start a live voice conversation with Avo.")
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        TalkToAvoRequest.shared.pending = true
        return .result()
    }
}

struct AvocadoShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: TalkToAvoIntent(), phrases: ["Talk to \(.applicationName)"],
                    shortTitle: "Talk to Avo", systemImageName: "waveform")
    }
}

@MainActor @Observable
final class TalkToAvoRequest {
    static let shared = TalkToAvoRequest()
    var pending = false
}
