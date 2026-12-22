const status = document.getElementById("status");
document.getElementById("start").addEventListener("click", async () => {
  status.textContent = "Requesting microphone…";
  const result = await chrome.runtime.sendMessage({ type: "START_LISTENING" });
  status.textContent = result?.ok ? "Wake-word listener starting. Say “hey browzy”." : result?.error || "Could not start.";
});
document.getElementById("stop").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "STOP_LISTENING" });
  status.textContent = "Stopped";
});
let gestureOn = false;
document.getElementById("gesture").addEventListener("click", async () => {
  gestureOn = !gestureOn;
  const result = await chrome.runtime.sendMessage({ type: "GESTURE_MODE", enabled: gestureOn });
  status.textContent = result?.ok ? `Gesture mode ${gestureOn ? "on" : "off"}` : result?.error;
});
document.getElementById("options").addEventListener("click", () => chrome.runtime.openOptionsPage());
chrome.runtime.onMessage.addListener(message => {
  if (message.type === "BROWZY_BROADCAST_STATUS") status.textContent = message.text || message.state;
});