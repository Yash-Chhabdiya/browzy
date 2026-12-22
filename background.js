// Browzy Bot MV3 service worker.
const OFFSCREEN_URL = "offscreen.html";

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)]
  });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ["USER_MEDIA", "AUDIO_PLAYBACK"],
    justification: "Run Web Speech recognition and speech synthesis outside the MV3 service worker."
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "BROWZY_BROADCAST_STATUS") {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "BROWZY_STATUS", state: message.state, text: message.text }).catch(() => {});
    });
    return;
  }
  (async () => {
    try {
      if (message.type === "START_LISTENING") {
        await ensureOffscreen();
        chrome.runtime.sendMessage({ type: "OFFSCREEN_START" }).catch(() => {});
        sendResponse({ ok: true });
        return;
      }
      if (message.type === "STOP_LISTENING") {
        chrome.runtime.sendMessage({ type: "OFFSCREEN_STOP" }).catch(() => {});
        sendResponse({ ok: true });
        return;
      }
      if (message.type === "EXECUTE_COMMAND") {
        const result = await handleCommand(message.command);
        sendResponse({ ok: true, result });
        return;
      }
      if (message.type === "GESTURE_MODE") {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "GESTURE_MODE", enabled: !!message.enabled });
        sendResponse({ ok: true });
        return;
      }
    } catch (error) {
      sendResponse({ ok: false, error: error.message || String(error) });
    }
  })();
  return true;
});

function normalize(text) {
  return String(text || "").toLowerCase().replace(/[,!?]/g, " ").replace(/\s+/g, " ").trim();
}

const SITE_ALIASES = {
  "take you forward": "https://takeuforward.org",
  "take u forward": "https://takeuforward.org",
  "takeuforward": "https://takeuforward.org",
  "geeks for geeks": "https://www.geeksforgeeks.org",
  "geeksforgeeks": "https://www.geeksforgeeks.org",
  "leetcode": "https://leetcode.com",
  "github": "https://github.com",
  "youtube": "https://www.youtube.com",
  "google": "https://www.google.com",
  "amazon": "https://www.amazon.com",
  "reddit": "https://www.reddit.com",
  "stackoverflow": "https://stackoverflow.com",
  "stack overflow": "https://stackoverflow.com",
  "linkedin": "https://www.linkedin.com",
  "twitter": "https://x.com",
  "x": "https://x.com",
  "chatgpt": "https://chatgpt.com",
  "open ai": "https://openai.com",
  "openai": "https://openai.com"
};

function parseIntent(raw) {
  const text = normalize(raw);
  if (/^(close|close the) tab$/.test(text)) return { action: "close_tab" };
  if (/^(next|switch to next) tab$/.test(text)) return { action: "next_tab" };
  if (/^(previous|prev|switch to previous) tab$/.test(text)) return { action: "previous_tab" };
  if (/^(scroll )?up$|^scroll up$/.test(text)) return { action: "scroll", direction: "up" };
  if (/^(scroll )?down$|^scroll down$/.test(text)) return { action: "scroll", direction: "down" };
  if (/^(go )?back$/.test(text)) return { action: "back" };
  if (/^(go )?forward$/.test(text)) return { action: "forward" };
  if (/^gesture mode on$/.test(text)) return { action: "gesture", enabled: true };
  if (/^gesture mode off$/.test(text)) return { action: "gesture", enabled: false };

  const searchMatch = text.match(/^search (.+?)(?: on (youtube|google|amazon|bing|duckduckgo))?$/);
  if (searchMatch) return { action: "search", query: searchMatch[1].trim(), engine: searchMatch[2] || "google" };

  const askGpt = text.match(/^(?:connect to gpt|ask gpt)(?:\s+(.+))?$/);
  if (askGpt) return { action: "ask_gpt", query: (askGpt[1] || "").trim() };

  const openMatch = text.match(/^open (.+)$/);
  if (openMatch) return { action: "open", site: openMatch[1].trim() };
  return { action: "search", query: text, engine: "google" };
}

function fastResolve(site) {
  const name = normalize(site);
  if (SITE_ALIASES[name]) return { action: "open", url: SITE_ALIASES[name], query: null, confidence: 0.99, source: "alias" };
  if (/^[a-z0-9-]+(\.[a-z]{2,})+$/.test(name)) {
    return { action: "open", url: `https://${name}`, query: null, confidence: 0.98, source: "domain" };
  }
  const compact = name.replace(/[^a-z0-9]/g, "");
  if (!compact) return null;
  // Fast guess is intentionally conservative for multi-word spoken names.
  if (name.split(" ").length === 1 && compact.length >= 3) {
    return { action: "open", url: `https://www.${compact}.com`, query: null, confidence: 0.72, source: "guess" };
  }
  return null;
}

function validHttpsUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !!u.hostname && !["localhost"].includes(u.hostname);
  } catch { return false; }
}

async function resolveWithOpenAI(command, siteName) {
  const settings = await chrome.storage.local.get(["openaiApiKey", "model"]);
  if (!settings.openaiApiKey) throw new Error("Missing OpenAI API key. Add it in Browzy Bot options.");
  const system = `You convert spoken browser commands into one strict JSON object. Return only JSON matching {"action":"open"|"search"|"ask_gpt","url":string|null,"query":string|null,"confidence":number}. Use HTTPS URLs only. Never return javascript:, data:, file:, chrome: or http URLs. For opening sites, resolve spoken brand names to their real official domain, not a mechanical .com guess. Examples: "take you forward" => https://takeuforward.org; "geeks for geeks" => https://www.geeksforgeeks.org; "leetcode" => https://leetcode.com; "github" => https://github.com. If uncertain, lower confidence. For search, provide query and null URL.`;
  const user = `Spoken command: ${command}\nSite name, if any: ${siteName || "none"}`;
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${settings.openaiApiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: settings.model || "gpt-4o-mini",
      temperature: 0,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "browser_intent",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              action: { type: "string", enum: ["open", "search", "ask_gpt"] },
              url: { type: ["string", "null"] },
              query: { type: ["string", "null"] },
              confidence: { type: "number", minimum: 0, maximum: 1 }
            },
            required: ["action", "url", "query", "confidence"]
          }
        }
      },
      messages: [{ role: "system", content: system }, { role: "user", content: user }]
    })
  });
  if (response.status === 429) throw new Error("OpenAI rate limit reached. Try again shortly.");
  if (!response.ok) throw new Error(`OpenAI request failed (${response.status}).`);
  const data = await response.json();
  const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}");
  if (parsed.action === "open" && !validHttpsUrl(parsed.url)) throw new Error("OpenAI returned an unsafe or invalid URL.");
  if (parsed.action === "search" && !parsed.query) throw new Error("OpenAI returned an empty search query.");
  return parsed;
}

async function confirmUrl(url) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return false;
  return new Promise(resolve => {
    chrome.tabs.sendMessage(tab.id, { type: "CONFIRM_URL", url }, response => {
      if (chrome.runtime.lastError) resolve(false);
      else resolve(!!response?.confirmed);
    });
  });
}

async function tellActiveTab(state, text) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "BROWZY_STATUS", state, text }).catch(() => {});
  chrome.runtime.sendMessage({ type: "SPEAK", text }).catch(() => {});
}

async function handleCommand(rawCommand) {
  const command = normalize(rawCommand);
  await tellActiveTab("thinking", `Heard: ${rawCommand}`);
  const intent = parseIntent(command);

  if (intent.action === "gesture") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "GESTURE_MODE", enabled: intent.enabled });
    await tellActiveTab("done", intent.enabled ? "Gesture mode on" : "Gesture mode off");
    return { message: intent.enabled ? "Gesture mode on" : "Gesture mode off" };
  }
  if (intent.action === "close_tab") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) await chrome.tabs.remove(tab.id);
    return { message: "Closing tab" };
  }
  if (intent.action === "next_tab" || intent.action === "previous_tab") {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    if (tabs.length > 1) {
      const active = tabs.findIndex(t => t.active);
      const next = intent.action === "next_tab" ? (active + 1) % tabs.length : (active - 1 + tabs.length) % tabs.length;
      await chrome.tabs.update(tabs[next].id, { active: true });
    }
    return { message: intent.action === "next_tab" ? "Next tab" : "Previous tab" };
  }
  if (intent.action === "back" || intent.action === "forward") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) await chrome.tabs.goBack ? chrome.tabs.goBack(tab.id) : chrome.tabs.sendMessage(tab.id, { type: "NAVIGATE", direction: intent.action });
    return { message: intent.action === "back" ? "Going back" : "Going forward" };
  }
  if (intent.action === "scroll") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: "SCROLL", direction: intent.direction });
    return { message: `Scrolling ${intent.direction}` };
  }
  if (intent.action === "search") {
    const engines = {
      google: "https://www.google.com/search?q=",
      youtube: "https://www.youtube.com/results?search_query=",
      amazon: "https://www.amazon.com/s?k=",
      bing: "https://www.bing.com/search?q=",
      duckduckgo: "https://duckduckgo.com/?q="
    };
    await chrome.tabs.create({ url: engines[intent.engine] + encodeURIComponent(intent.query) });
    await tellActiveTab("done", `Searching ${intent.query} on ${intent.engine}`);
    return { message: `Searching ${intent.query} on ${intent.engine}` };
  }
  if (intent.action === "ask_gpt") {
    const q = intent.query || rawCommand;
    const url = "https://chatgpt.com/?q=" + encodeURIComponent(q);
    await chrome.tabs.create({ url });
    return { message: `Opening ChatGPT for ${q}` };
  }
  if (intent.action === "open") {
    let resolved = fastResolve(intent.site);
    // Multiword/known uncertain phrases use the model. A one-word guess is allowed as fast path.
    if (!resolved || resolved.confidence < 0.8) {
      try {
        const ai = await resolveWithOpenAI(rawCommand, intent.site);
        if (ai.action === "open" && ai.url && ai.confidence >= 0.65 && validHttpsUrl(ai.url)) {
          resolved = { ...ai, source: "openai" };
        } else if (ai.action === "open" && ai.url) {
          const confirmed = await confirmUrl(ai.url);
          if (!confirmed) return { message: "Cancelled opening the website." };
          resolved = { ...ai, source: "openai-confirmed" };
        }
      } catch (error) {
        if (!resolved) {
          const fallback = `https://www.${intent.site.replace(/[^a-z0-9]/gi, "").toLowerCase()}.com`;
          resolved = { action: "open", url: fallback, confidence: 0.45, source: "fallback" };
        }
      }
    }
    if (!resolved || !validHttpsUrl(resolved.url)) throw new Error("I couldn't resolve that website safely.");
    if (resolved.confidence < 0.65) {
      const ok = await confirmUrl(resolved.url);
      if (!ok) return { message: "Cancelled opening the website." };
    }
    await chrome.tabs.create({ url: resolved.url });
    await tellActiveTab("done", `Opening ${resolved.url}`);
    return { message: `Opening ${resolved.url}`, url: resolved.url };
  }
  return { message: "I didn't understand that command." };
}
