# Chow Chow on iPhone

The Chow Chow iPhone app connects to your food journal. It opens the hosted Companion in a persistent WKWebView. The existing Home, Journal, Library, Insights, conversation history, profiles and Settings use the same deployed UI and backend as the web app.

Open Chow Chow and enter your Workspace access ID. The HTTPS connection goes through the Cloudflare tunnel to the Workspace gateway, which checks the Companion grant and issues a host-bound session. WebKit keeps the session cookies between launches. Sign out in Companion Settings.

Open **Settings** using the sliders in the Companion header. Under **Microphone**, choose **Automatic** (the default) to use the input selected by iOS, including a Bluetooth headset. Choose **Meta glasses** to require the glasses mic. To connect glasses, tap **Manage** beside **Meta glasses** and enable **Use glasses for Chow Chow chat**.

Tap the chat mic and speak. Tap the square stop button to stop dictation and edit the transcript, or tap the send arrow while speaking to send the finalized transcript. The waveform shows the input level and the active mic’s name. If the active input changes during Automatic dictation, Chow Chow ends the recording and transcribes the audio already captured. Whisper transcribes the recording once on the iPhone after you stop or send. Tap × to discard the recording. Audio stays in memory. When glasses chat is available, tapping the name starts a new recording with the other microphone choice, and the camera popover offers a one-time switch to the iPhone camera. Tap **+** to take a photo, pick one from the photo library or upload a file. **Camera** takes a standalone glasses photo when glasses chat is enabled. Chow Chow reads the response through the selected glasses output. The existing composer works independently when glasses are disconnected. Live video is available in the glasses panel.

Library searches, food and recipe details, and serving calculations use the existing authenticated Companion endpoints. For a question about a selected food, the UI posts its canonical ID and question to `/api/library/food-companion`. The backend calls Food DB’s `POST /api/v1/companion` with the server-held agent token. Catalog reads use a separate server-held token. The journal stores the selected food and portion in the signed-in profile.

To check the chat bridge with sample data, run `npm ci && npm run build && node tests/ios-glasses.mjs` from `studio/patient-studio` with desktop Chrome installed.

The first Xcode build downloads a checksum-verified whisper.cpp framework and a 60 MB quantized multilingual base model. The model ships inside Chow Chow and needs no runtime download.

## Install Chow Chow

You need a Mac with Xcode 26.4 or later, an iPhone running iOS 17.2 or later, and a journal or Workspace access ID. A fresh build needs internet access to fetch dependencies. You can connect the app to a standalone Chow Chow server over HTTPS or use the existing Workspace gateway if you have access.

1. Clone the whole repository and open the Xcode project. The iPhone target also reads its shared composer from the Studio directory.

   ```sh
   git clone https://github.com/chowchowlabs/chow-chow.git
   cd chow-chow
   open ios/ChowChowGlasses.xcodeproj
   ```

2. In **Xcode → Settings → Accounts**, sign in with your Apple Account. Select the **Chow Chow** target, then **Signing & Capabilities**. Enable automatic signing, select your own team, and set a unique bundle identifier such as `com.yourname.chowchow`. A free Personal Team can install this target on your device. Its signing profile lasts seven days, after which you can run the project again to renew it. [Apple’s Personal Team guide](https://developer.apple.com/help/account/basics/about-your-developer-account/)
3. Connect and unlock your iPhone, tap **Trust**, and select it as the run destination. On the phone, enable **Settings → Privacy & Security → Developer Mode**, restart, and confirm. Pair it in Xcode first if the switch is hidden. [Apple’s Developer Mode guide](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/)
4. For a standalone installation, set `CHOW_CHOW_COMPANION_HOST` in `ChowChowGlasses/ChowChow.xcconfig` to your HTTPS hostname, without a path, scheme or port. Then choose the **Chow Chow** scheme and press **⌘R**. If the phone reports **Untrusted Developer**, open **Settings → General → VPN & Device Management**, select your Apple developer identity and trust it, then reopen Chow Chow.
5. Enter the access ID issued by the server or Workspace you selected. For optional Meta glasses, follow the steps below. To use the web app instead, open [Chow Chow Companion](https://demos.avocadolabs.org/open/companion?path=%2Fpatient%2Fstudio%2F) in a browser with the same Workspace access.

## Start a Live conversation from the Home Screen

1. Open Chow Chow and sign in. To use Meta glasses, connect them in **Settings → Meta glasses → Manage**.
2. In iPhone **Shortcuts**, tap **+**, add Chow Chow’s **Talk to Chow Chow** action, and use **Details → Add to Home Screen**.
3. Tap **Talk to Chow Chow** to open Chow Chow and start GPT-Live. Allow microphone access when prompted. The camera stays off until a photo is needed. Ask Chow Chow what’s on your plate, or ask it to save a meal to your journal.
4. Tap the square in the composer to end the conversation. You can also start Live with the waveform in Chow Chow chat.

## Test the glasses in Chow Chow

1. Pair and update the glasses in Meta AI and enable Meta AI’s Developer Mode. Open the glasses panel in Chow Chow, tap **Connect in Meta AI**, and finish setup there. The test controls appear after the Bluetooth link and Meta AI registration are ready. Chow Chow uses the documented Bluetooth Classic configuration for local development. [Meta’s setup guidance](https://github.com/meta/meta-wearables-dat-ios/issues/354)
2. Tap **Take Photo** to capture a still on the glasses, and allow camera access in Meta AI if prompted. Chow Chow opens the resulting photo when it arrives. [Meta’s standalone photo capture documentation](https://github.com/meta/meta-wearables-dat-ios/blob/main/plugins/mwdat-ios/skills/camera-capture/SKILL.md)
3. Tap **Start Live Video**. Confirm the preview moves and the frame count increases, then tap **Stop Video**.
4. Tap **Start Microphone** and allow the microphone permission in iOS. Speak and watch the meter and audio buffer count. The test displays the selected glasses microphone. Tap **Stop Microphone** when done. [Meta’s microphone guidance](https://github.com/meta/meta-wearables-dat-ios/discussions/337)
5. Choose the glasses as your audio output in iPhone Control Center and tap **Test Glasses Speakers**. Confirm the greeting comes through the glasses.

The **Glasses Check** scheme opens this test directly using the Wi‑Fi camera configuration. It needs a development team that can sign **Hotspot Configuration** and **Access Wi‑Fi Information**. [Apple’s signing capabilities](https://developer.apple.com/help/account/reference/supported-capabilities-ios)
