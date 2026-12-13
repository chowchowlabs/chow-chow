# Chow Chow voice meal logging evaluation

December 10, 2026 · Local Companion deployment · Disposable PostgreSQL journal

Three consecutive Chrome runs exercised GPT-Live with four synthetic microphone recordings and one simulated glasses photo. “What foods are on my plate?” triggered one capture. “I only ate half the rice” followed by “Actually, a third” replaced the rice portion. “Log it” created one journal entry. Each run reloaded the journal, checked the rice calculation against that run’s served estimate, and verified that the dal intake stayed unknown. The last run also matched the saved chat reply and its entry ID against the text handed to the browser for playback.

| End of supplied audio to observed result | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Photo analysis in journal draft | 6.4 s | 10.8 s | 7.9 s |
| First correction in draft | 1.8 s | 1.9 s | 1.6 s |
| Revised portion in draft | 1.5 s | 1.9 s | 1.9 s |
| Save receipt submitted for playback | 1.9 s | 1.6 s | 1.9 s |

The [12 specialist cases](specialist-cases.json) passed with deterministic routing and again against the real routing endpoint. The routing run used fixed analyzer and journal fixtures to isolate decisions made by the fast paths and Haiku. Cases cover an ambiguous food, a negated or hypothetical save, a retry after a blurry image, a failed write, duplicate saves after reload, a spoken description with consumption in the first request, and a combined nutrition lookup and save.

An earlier live run received the complete correction transcript while photo analysis was in flight, but GPT-Live skipped delegation and announced an unverified outcome. A [voice regression case](voice-cases.json) now withholds the handoff on purpose. Browser tests exercised the fallback on simulated phone and glasses routes, verified that preview cancellation sends no image, and checked that sending a reviewed photo reuses that capture. They also kept the microphone enabled through a simulated clink and checked that “stop” interrupts a meal readout after its opening grace period.

A separate browser run sent a typed request through Flash to log a meal with 100 g of rice eaten and dal also present. The journal stored 100 g of rice, left the dal intake unknown, and saved the description without a photo.

The simulator exercised real upstream inference and the app’s playback requests. Physical glasses, speaker audio quality, and ordinary conversational interruption timing still need a device test.
