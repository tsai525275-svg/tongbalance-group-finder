const PAGE_SOURCE = "tongbalance-maps-finder-page";
const EXTENSION_SOURCE = "tongbalance-maps-finder-extension";

function sendToPage(type, data = {}) {
  window.postMessage({ source: EXTENSION_SOURCE, type, ...data }, "*");
}

async function announceReady() {
  try {
    const { mapsSearchCheckpoint, mapsLastResults } = await chrome.storage.local.get([
      "mapsSearchCheckpoint",
      "mapsLastResults"
    ]);
    sendToPage("MAPS_EXTENSION_READY", {
      resumable: Boolean(mapsSearchCheckpoint),
      inputs: mapsSearchCheckpoint?.inputs || null,
      results: mapsSearchCheckpoint?.results || mapsLastResults || []
    });
  } catch {
    sendToPage("MAPS_EXTENSION_READY");
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window || event.data?.source !== PAGE_SOURCE) return;
  if (event.data.type === "PING_MAPS") announceReady();
  if (event.data.type === "START_MAPS_SEARCH") {
    chrome.runtime.sendMessage({ type: "START_MAPS_SEARCH", inputs: event.data.inputs });
  }
  if (event.data.type === "RESUME_MAPS_SEARCH") {
    chrome.runtime.sendMessage({ type: "RESUME_MAPS_SEARCH" });
  }
  if (event.data.type === "RESET_MAPS_SEARCH") {
    chrome.runtime.sendMessage({ type: "RESET_MAPS_SEARCH" });
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (!message?.type?.startsWith("MAPS_")) return;
  sendToPage(message.type, message);
});

announceReady();
