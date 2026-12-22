// Page UI, scrolling and optional hand-gesture pointer.
(() => {
  if (window.__browzyInstalled) return;
  window.__browzyInstalled = true;
  let indicator;
  function showStatus(state, text) {
    if (!indicator) {
      indicator = document.createElement("div");
      indicator.id = "__browzy_status";
      Object.assign(indicator.style, {
        position: "fixed", right: "16px", bottom: "16px", zIndex: "2147483647",
        padding: "10px 14px", borderRadius: "12px", background: "#172554",
        color: "white", font: "13px/1.4 system-ui,sans-serif",
        boxShadow: "0 5px 22px #0004", maxWidth: "280px", pointerEvents: "none"
      });
      document.documentElement.appendChild(indicator);
    }
    indicator.textContent = `${state.toUpperCase()} · ${text || ""}`;
    indicator.style.background = state === "error" ? "#991b1b" : state === "done" ? "#166534" : "#172554";
    if (state === "done") setTimeout(() => indicator?.remove(), 2600);
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "CONFIRM_URL") {
      const confirmed = window.confirm(`Browzy Bot thinks you meant ${message.url}. Open it?`);
      sendResponse({ confirmed });
      return true;
    }
    if (message.type === "BROWZY_STATUS") showStatus(message.state, message.text);
    if (message.type === "SCROLL") window.scrollBy({ top: message.direction === "down" ? 600 : -600, behavior: "smooth" });
    if (message.type === "NAVIGATE") message.direction === "back" ? history.back() : history.forward();
    if (message.type === "GESTURE_MODE") toggleGesture(message.enabled);
  });

  let gesture = null;
  async function toggleGesture(enabled) {
    if (!enabled) {
      stopGesture();
      showStatus("done", "Gesture mode off");
      return;
    }
    if (gesture) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      await startGesture(stream);
    } catch (error) {
      showStatus("error", `Camera unavailable or permission denied: ${error.message}`);
    }
  }

  async function startGesture(stream) {
    const video = document.createElement("video");
    video.autoplay = true; video.muted = true; video.playsInline = true; video.srcObject = stream;
    const layer = document.createElement("div");
    layer.id = "__browzy_gesture";
    Object.assign(layer.style, { position: "fixed", inset: "0", zIndex: "2147483646", pointerEvents: "none" });
    const cursor = document.createElement("div");
    Object.assign(cursor.style, { position: "fixed", width: "18px", height: "18px", borderRadius: "50%", background: "#22d3ee", border: "2px solid white", boxShadow: "0 0 0 3px #0891b2aa", transform: "translate(-50%,-50%)", left: "50%", top: "50%" });
    const preview = document.createElement("div");
    Object.assign(preview.style, { position: "fixed", right: "12px", top: "12px", width: "180px", height: "135px", border: "2px solid #22d3ee", borderRadius: "10px", overflow: "hidden", background: "#111" });
    Object.assign(video.style, { width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" });
    preview.appendChild(video); layer.append(cursor, preview); document.documentElement.appendChild(layer);
    const settings = await chrome.storage.local.get(["gestureArea"]);
    const area = settings.gestureArea || { x: 0.15, y: 0.15, width: 0.7, height: 0.7 };
    const moduleUrl = chrome.runtime.getURL("assets/mediapipe/vision_bundle.mjs");
    const { FilesetResolver, HandLandmarker } = await import(moduleUrl);
    const vision = await FilesetResolver.forVisionTasks(chrome.runtime.getURL("assets/mediapipe/wasm"));
    const hand = await HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: chrome.runtime.getURL("assets/mediapipe/hand_landmarker.task"), delegate: "GPU" },
      runningMode: "VIDEO", numHands: 1
    });
    await video.play();
    gesture = { stream, video, layer, cursor, hand, lastTime: -1, x: innerWidth / 2, y: innerHeight / 2, pinch: false, scrollPinch: false, area };
    showStatus("listening", "Gesture mode on — pinch to click, two fingers to scroll.");
    const loop = () => {
      if (!gesture) return;
      if (video.readyState >= 2) {
        const now = performance.now();
        const result = hand.detectForVideo(video, now);
        const lm = result.landmarks?.[0];
        if (lm) {
          const index = lm[8], thumb = lm[4], middle = lm[12];
          const nx = Math.min(1, Math.max(0, (1 - index.x - area.x) / area.width));
          const ny = Math.min(1, Math.max(0, (index.y - area.y) / area.height));
          const tx = nx * innerWidth, ty = ny * innerHeight;
          gesture.x += (tx - gesture.x) * 0.28; gesture.y += (ty - gesture.y) * 0.28;
          cursor.style.left = `${gesture.x}px`; cursor.style.top = `${gesture.y}px`;
          const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
          const pinchNow = dist(index, thumb) < 0.045;
          const twoPinch = dist(index, middle) < 0.05;
          if (pinchNow && !gesture.pinch) {
            const target = document.elementFromPoint(gesture.x, gesture.y);
            if (target) {
              target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: gesture.x, clientY: gesture.y, pointerType: "mouse" }));
              target.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: gesture.x, clientY: gesture.y, view: window }));
              target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: gesture.x, clientY: gesture.y, pointerType: "mouse" }));
            }
          }
          if (twoPinch && gesture.scrollPinch) window.scrollBy({ top: (gesture.prevY - gesture.y) * 1.8, behavior: "auto" });
          gesture.prevY = gesture.y;
          gesture.pinch = pinchNow; gesture.scrollPinch = twoPinch;
        }
      }
      gesture.raf = requestAnimationFrame(loop);
    };
    gesture.raf = requestAnimationFrame(loop);
  }

  function stopGesture() {
    if (!gesture) return;
    cancelAnimationFrame(gesture.raf);
    gesture.hand.close();
    gesture.stream.getTracks().forEach(track => track.stop());
    gesture.layer.remove();
    gesture = null;
  }
})();