# Browzy Bot

A Manifest V3 Chrome extension for voice and hand-gesture browser control.

## What it does

- Wake phrase: "hey browzy", including "hey browsy" and "hey brozy".
- One command after the wake phrase, followed by a return to wake-word mode.
- Open websites, search Google/YouTube/Amazon/Bing/DuckDuckGo, switch/close tabs, scroll, and navigate back/forward.
- Optional OpenAI-powered spoken-name-to-domain resolution.
- Optional hand tracking with MediaPipe Tasks Vision, loaded from local extension files.
- Offline command/site-alias evaluation with 35+ utterances.

## How it works

### Voice and MV3

Manifest V3 service workers do not provide a normal DOM/audio environment for Web Speech recognition. Browzy Bot therefore creates an offscreen extension document and runs `SpeechRecognition` there. The service worker remains responsible for Chrome APIs such as tabs. Recognition is continuous in wake-word mode, then a one-shot recognition captures the command. When recognition ends, it restarts automatically while enabled.

The browser may require microphone permission the first time. Click **Start wake word** in the popup to initiate the listener from a user gesture, then allow microphone access. Web Speech API availability and behavior depend on Chrome version, operating system, language pack and browser speech service. Some Chrome implementations may not permit recognition in an offscreen document; if that happens, this implementation reports the error and you may need to move recognition to a visible extension page.

### Command resolution

A deterministic parser handles common commands without an API call. Known aliases include `take you forward` → `takeuforward.org`, `geeks for geeks` → `geeksforgeeks.org`, and `leetcode` → `leetcode.com`. A conservative fast path guesses `www.<name>.com` for a single unfamiliar word. Multi-word spoken site names use OpenAI when configured.

The OpenAI system prompt asks for strict JSON with `action`, `url`, `query` and `confidence`, and includes examples of spoken names that do not map to `.com`. Chat Completions uses JSON Schema output. Returned URLs are checked for HTTPS and a hostname before use. Low-confidence results trigger a confirmation prompt. If the API key is missing or the request fails, Browzy Bot falls back to a simple `.com` guess; review the URL before relying on it.

The API key is entered in Options and stored in `chrome.storage.local`. It is never hardcoded or written to logs. Only the short recognized command and site name are sent to OpenAI, and only when the resolver needs it. The API key is sent to OpenAI as the authorization credential.

### Gesture control

Gesture mode uses the local MediaPipe Tasks Vision JavaScript module, WASM runtime and Hand Landmarker model. Camera frames are processed in the browser; they are not uploaded. The index fingertip controls an overlay cursor, thumb-index pinch dispatches page pointer/click events, and index-middle pinch plus movement scrolls the page.

**Important limitation:** Chrome extensions cannot move the real operating-system mouse cursor. Browzy Bot draws a virtual cursor over the current web page and dispatches events to page elements. Some sites may ignore synthetic events or require trusted physical input. Browser-internal pages, the Chrome Web Store and some protected pages do not allow content scripts.

Run the asset setup script once to place MediaPipe files locally:
- Windows: `.\download-mediapipe-assets.ps1`
- macOS/Linux: `sh ./download-mediapipe-assets.sh`

This downloads the official npm package assets and hand landmark model into `assets/mediapipe`. The extension does not load remote scripts at runtime. If you redistribute the extension, include these downloaded assets and review MediaPipe's license.

## File structure

```text
browzy-bot/
  manifest.json
  background.js
  offscreen.html
  offscreen.js
  content.js
  popup.html
  popup.js
  options.html
  options.js
  ui.css
  assets/mediapipe/          # local files populated by setup script
  eval/utterances.json
  eval/run-eval.js
  download-mediapipe-assets.ps1
  download-mediapipe-assets.sh
```

## Install

1. Unzip the project.
2. To enable gesture mode, run the MediaPipe asset setup script. Voice and browser commands can be tested without those files.
3. Open `chrome://extensions`.
4. Turn on **Developer mode**.
5. Select **Load unpacked** and choose the `browzy-bot` folder.
6. Open the extension's **Options** page and add your own OpenAI API key if you want AI site resolution. Choose a model.
7. Click the extension icon and choose **Start wake word**. Grant microphone access when prompted.
8. Say "hey browzy" and then a command. You can also say the wake phrase and command in one utterance, e.g. "hey browzy open github".

## Usage

- `hey browzy` → waits for one command.
- `hey browzy open github`
- `hey browzy open take you forward`
- `hey browzy search react hooks on youtube`
- `hey browzy search mechanical keyboards on amazon`
- `hey browzy close tab`
- `hey browzy next tab` / `previous tab`
- `hey browzy scroll down` / `scroll up`
- `hey browzy go back` / `go forward`
- `hey browzy gesture mode on` / `gesture mode off`
- `hey browzy ask GPT what is retrieval augmented generation`

The extension speaks the interpreted command and displays a small status indicator on the active page. The popup can start/stop wake listening and toggle gestures.

## Permissions

- `storage`: save the user's API key, model selection and gesture active-area settings locally.
- `tabs`: open, close and switch browser tabs.
- `activeTab`: interact with the current tab after user interaction.
- `offscreen`: host Web Speech recognition and speech synthesis outside the MV3 service worker.
- `host_permissions` for `https://api.openai.com/*`: call the OpenAI API.
- `<all_urls>`: inject the status/gesture content script and allow page-level scroll/navigation controls. This is broad; restrict matches to the sites you use if desired.
- Microphone and camera are requested by the browser at runtime through Web APIs, not by embedding credentials or uploading media.

## Evaluation

Run:

```bash
node eval/run-eval.js
```

The script evaluates 35 fixed utterances against deterministic intent parsing and known site aliases. The expected offline result is **35/35 (100%)** for this fixture. This is not a measure of speech recognition quality, live OpenAI resolution accuracy, or whether a destination site is reachable. The test intentionally does not call OpenAI, so it is repeatable and has no API cost.

## Limitations and security notes

- Web Speech recognition may rely on the browser's speech service. Voice is not guaranteed to work offline.
- Continuous wake-word recognition can increase battery and microphone usage. Stop it from the popup when not needed.
- Chrome may reject Web Speech recognition in an offscreen document on some builds. The popup reports startup errors; a visible extension page may be needed on affected builds.
- Low-confidence URL confirmation uses the browser's JavaScript confirmation dialog; browser policies may suppress it in some contexts.
- The `.com` fallback is only a guess and can be wrong.
- Synthetic gesture clicks are not trusted OS input and may not work on every site.
- Gesture tracking needs a camera and local MediaPipe assets. Camera frames stay on-device.
- Do not commit API keys. Never put your OpenAI key in source code, screenshots, GitHub, or a public ZIP. Remove the key from Options before sharing your local Chrome profile.
- Keep dependencies and model assets up to date, and review their licenses before redistribution.
