// Web Speech recognition runs in an extension document, not the MV3 service worker.
const SpeechRecognition = self.SpeechRecognition || self.webkitSpeechRecognition;
let recognition = null;
let enabled = false;
let handling = false;
let restartTimer = null;

function speak(text) {
  if (!text || !("speechSynthesis" in self)) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1;
  speechSynthesis.speak(utterance);
}

function status(state, text) {
  chrome.runtime.sendMessage({ type: "BROWZY_BROADCAST_STATUS", state, text }).catch(() => {});
}

function startRecognition() {
  if (!enabled || handling) return;
  if (!SpeechRecognition) {
    status("error", "Speech recognition is not supported in this browser.");
    return;
  }
  try {
    recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;
    recognition.onresult = async (event) => {
      const result = event.results[event.results.length - 1];
      const transcript = Array.from(result).map(x => x.transcript).join(" ").toLowerCase().trim();
      if (!transcript) return;
      const cleaned = transcript.replace(/[.,!?]/g, "").trim();
      const wake = cleaned.match(/\b(hey browzy|hey browsy|hey brozy|hey browser)\b/);
      if (!wake) return;
      const command = cleaned.slice(wake.index + wake[0].length).trim();
      if (!command) {
        handling = true;
        status("listening", "Listening for your command…");
        speak("I'm listening");
        // One-shot command listener replaces wake listener.
        recognition.stop();
        startOneShot();
      } else {
        handling = true;
        recognition.stop();
        await processCommand(command);
      }
    };
    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        enabled = false;
        status("error", "Microphone permission denied. Allow microphone access and try again.");
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        status("error", `Speech error: ${event.error}`);
      }
    };
    recognition.onend = () => {
      if (enabled && !handling) {
        clearTimeout(restartTimer);
        restartTimer = setTimeout(startRecognition, 700);
      }
    };
    recognition.start();
    status("listening", "Wake word active: say “hey browzy”.");
  } catch (e) {
    status("error", `Couldn't start microphone: ${e.message}`);
  }
}

function startOneShot() {
  if (!enabled) { handling = false; return; }
  const one = new SpeechRecognition();
  let finished = false;
  one.lang = "en-IN";
  one.continuous = false;
  one.interimResults = false;
  one.maxAlternatives = 1;
  one.onresult = async (event) => {
    if (finished) return;
    finished = true;
    const command = event.results[0][0].transcript.trim();
    await processCommand(command);
  };
  one.onerror = (event) => {
    if (event.error === "not-allowed") status("error", "Microphone permission denied.");
    else status("error", `Couldn't hear the command (${event.error}).`);
  };
  one.onend = () => {
    if (!finished) {
      status("done", "I didn't catch that. Say hey browzy to try again.");
      handling = false;
      setTimeout(startRecognition, 800);
    }
  };
  try { one.start(); } catch (e) {
    status("error", e.message);
    handling = false;
    setTimeout(startRecognition, 800);
  }
}

async function processCommand(command) {
  status("thinking", `Processing: ${command}`);
  speak(`I heard ${command}`);
  try {
    const response = await chrome.runtime.sendMessage({ type: "EXECUTE_COMMAND", command });
    if (!response?.ok) throw new Error(response?.error || "Command failed");
    status("done", response.result?.message || "Done");
    speak(response.result?.message || "Done");
  } catch (e) {
    status("error", e.message);
    speak(e.message);
  } finally {
    handling = false;
    if (enabled) setTimeout(startRecognition, 1000);
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "OFFSCREEN_START") {
    enabled = true;
    handling = false;
    startRecognition();
  } else if (message.type === "OFFSCREEN_STOP") {
    enabled = false;
    handling = false;
    clearTimeout(restartTimer);
    try { recognition?.stop(); } catch {}
    status("done", "Wake word listener stopped.");
  } else if (message.type === "SPEAK") {
    speak(message.text);
  }
});
