const ids = ["areaX", "areaY", "areaW", "areaH"];
async function load() {
  const data = await chrome.storage.local.get(["openaiApiKey", "model", "gestureArea"]);
  document.getElementById("apiKey").value = data.openaiApiKey || "";
  document.getElementById("model").value = data.model || "gpt-4o-mini";
  const a = data.gestureArea || { x: 0.15, y: 0.15, width: 0.7, height: 0.7 };
  [a.x, a.y, a.width, a.height].forEach((v, i) => document.getElementById(ids[i]).value = v);
}
document.getElementById("save").addEventListener("click", async () => {
  const gestureArea = {
    x: Number(document.getElementById("areaX").value),
    y: Number(document.getElementById("areaY").value),
    width: Number(document.getElementById("areaW").value),
    height: Number(document.getElementById("areaH").value)
  };
  const openaiApiKey = document.getElementById("apiKey").value.trim();
  const model = document.getElementById("model").value;
  await chrome.storage.local.set({ openaiApiKey, model, gestureArea });
  document.getElementById("saved").textContent = " Saved locally.";
});
load();