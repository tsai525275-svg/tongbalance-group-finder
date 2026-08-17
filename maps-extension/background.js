const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SEARCH_SCROLL_INTERVAL_MS = 2500;
const DETAIL_INTERVAL_MS = 1800;
const KEYWORD_INTERVAL_MS = 12000;
const MAX_SCROLL_ROUNDS = 35;
const DETAIL_READY_TIMEOUT_MS = 12000;
const control = { active: false, cancelled: false, blocked: false, sourceTabId: null, searchWindowId: null, searchTabId: null, detailTabId: null };

function splitKeywords(value) {
  return String(value || "")
    .replace(/\s+(?:OR|或)\s+/gi, "\n")
    .split(/[\n,，、;；|]+/)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

function normalizeInputs(value = {}) {
  return {
    country: String(value.country || "").trim(),
    city: String(value.city || "").trim(),
    district: String(value.district || "").trim(),
    radiusKm: Math.max(1, Math.min(500, Number(value.radiusKm) || 30)),
    count: Math.max(1, Math.min(1000, Number(value.count) || 1)),
    keywords: String(value.keywords || "").trim()
  };
}

function locationText(inputs) {
  return [inputs.country, inputs.city, inputs.district].filter(Boolean).join(" ");
}

function mapsSearchUrl(query) {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
}

function coordinateFromUrl(url) {
  const text = String(url || "");
  let match = text.match(/!3d(-?\d+(?:\.\d+)?).*?!4d(-?\d+(?:\.\d+)?)/);
  if (!match) match = text.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

function haversineKm(origin, destination) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const earthRadiusKm = 6371.0088;
  const deltaLat = radians(destination.lat - origin.lat);
  const deltaLng = radians(destination.lng - origin.lng);
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(radians(origin.lat)) * Math.cos(radians(destination.lat)) * Math.sin(deltaLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeMapsUrl(value) {
  try {
    const url = new URL(value);
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return String(value || "");
  }
}

function resultKey(result) {
  if (result.placeId) return "place:" + result.placeId;
  const normalizedUrl = normalizeMapsUrl(result.mapsUrl || result.url || "");
  if (normalizedUrl) return "url:" + normalizedUrl.toLowerCase();
  return "text:" + [result.name, result.address].map((part) => String(part || "").trim().toLowerCase()).join("|");
}

async function notify(tabId, message) {
  if (!tabId) return;
  try { await chrome.tabs.sendMessage(tabId, message); } catch {}
}

async function saveCheckpoint(inputs, results, extra = {}) {
  const checkpoint = { inputs, results, savedAt: new Date().toISOString(), ...extra };
  await chrome.storage.local.set({
    mapsSearchCheckpoint: checkpoint,
    mapsLastResults: results,
    mapsLastStatus: extra.status || "搜尋中"
  });
}

async function waitControlled(ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (control.cancelled) throw new Error("__CANCELLED__");
    await sleep(Math.min(500, until - Date.now()));
  }
}

async function waitUntilLoaded(tabId, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (control.cancelled) throw new Error("__CANCELLED__");
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete") return tab;
    await sleep(250);
  }
  return chrome.tabs.get(tabId);
}

async function navigate(tabId, url, active = false) {
  await chrome.tabs.update(tabId, { url, active });
  const tab = await waitUntilLoaded(tabId);
  await waitControlled(2200);
  return chrome.tabs.get(tab.id);
}

async function pageState(tabId) {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const bodyText = (document.body?.innerText || "").slice(0, 12000);
      const blocked = /unusual traffic|not a robot|recaptcha|我不是機器人|異常流量|không phải là người máy/i.test(bodyText)
        || /\/sorry\//i.test(location.pathname);
      return { blocked, href: location.href, title: document.title };
    }
  });
  return execution?.result || { blocked: false, href: "" };
}

async function stopForVerification(tabId, inputs, results, keywordIndex, phase) {
  control.blocked = true;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab?.windowId) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  await chrome.tabs.update(tabId, { active: true }).catch(() => {});
  await saveCheckpoint(inputs, results, {
    keywordIndex,
    phase,
    status: "Google 要求真人驗證，已保存進度"
  });
  await notify(control.sourceTabId, {
    type: "MAPS_BLOCKED",
    status: "Google 要求真人驗證：請在 Google 分頁完成驗證，回系統按「繼續搜尋」。",
    results
  });
}

async function scanSearchPage(tabId) {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const bodyText = (document.body?.innerText || "").slice(0, 12000);
      const blocked = /unusual traffic|not a robot|recaptcha|我不是機器人|異常流量|không phải là người máy/i.test(bodyText)
        || /\/sorry\//i.test(location.pathname);
      const links = [];
      const seen = new Set();
      for (const anchor of document.querySelectorAll('a[href*="/maps/place/"]')) {
        const href = anchor.href || "";
        if (!href || seen.has(href)) continue;
        seen.add(href);
        links.push(href);
      }
      const placeAnchors = [...document.querySelectorAll('a[href*="/maps/place/"]')];
      const feed = document.querySelector('div[role="feed"]') || [...document.querySelectorAll("div")]
        .filter((element) => element.clientHeight > 150
          && element.scrollHeight > element.clientHeight + 120
          && element.querySelector('a[href*="/maps/place/"]'))
        .sort((left, right) => right.scrollHeight - left.scrollHeight)[0];
      const endReached = /已經沒有更多結果|You've reached the end of the list|Bạn đã xem hết danh sách/i.test(bodyText);
      if (feed) feed.scrollTo({ top: feed.scrollHeight, behavior: "auto" });
      else placeAnchors.at(-1)?.scrollIntoView({ block: "end", behavior: "auto" });
      return { blocked, links, endReached, href: location.href, hasFeed: Boolean(feed) };
    }
  });
  return execution?.result || { blocked: false, links: [], endReached: true, href: "", hasFeed: false };
}

async function resolveCenter(searchTabId, inputs) {
  const query = locationText(inputs);
  const tab = await navigate(searchTabId, mapsSearchUrl(query), true);
  let center = coordinateFromUrl(tab.url);
  for (let attempt = 0; attempt < 8 && !center; attempt++) {
    const scan = await scanSearchPage(searchTabId);
    if (scan.blocked) return { blocked: true };
    center = coordinateFromUrl(scan.href) || scan.links.map(coordinateFromUrl).find(Boolean) || null;
    if (!center) await waitControlled(1200);
  }
  return { blocked: false, center };
}

async function collectCandidateUrls(searchTabId, query, wanted, inputs, results, keywordIndex) {
  await navigate(searchTabId, mapsSearchUrl(query), true);
  const collected = new Map();
  let stagnantRounds = 0;
  for (let round = 1; round <= MAX_SCROLL_ROUNDS && collected.size < wanted; round++) {
    if (control.cancelled) throw new Error("__CANCELLED__");
    const before = collected.size;
    const scan = await scanSearchPage(searchTabId);
    if (scan.blocked) {
      await stopForVerification(searchTabId, inputs, results, keywordIndex, "list");
      return { blocked: true, urls: [...collected.values()] };
    }
    for (const url of scan.links) collected.set(normalizeMapsUrl(url), url);
    stagnantRounds = collected.size === before ? stagnantRounds + 1 : 0;
    await notify(control.sourceTabId, {
      type: "MAPS_STATUS",
      status: `正在讀取 Google Maps 清單：關鍵字「${query}」，已發現 ${collected.size} 個候選店家`,
      results
    });
    if (scan.endReached || stagnantRounds >= 7) break;
    await waitControlled(SEARCH_SCROLL_INTERVAL_MS);
  }
  return { blocked: false, urls: [...collected.values()] };
}

async function extractPlaceDetail(tabId) {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const bodyText = (document.body?.innerText || "").slice(0, 14000);
      const blocked = /unusual traffic|not a robot|recaptcha|我不是機器人|異常流量|không phải là người máy/i.test(bodyText)
        || /\/sorry\//i.test(location.pathname);
      const textFrom = (...selectors) => {
        for (const selector of selectors) {
          const element = document.querySelector(selector);
          const value = (element?.innerText || element?.textContent || element?.getAttribute("aria-label") || "").trim();
          if (value) return value;
        }
        return "";
      };
      const cleanLabel = (value, patterns) => {
        let output = String(value || "").trim();
        for (const pattern of patterns) output = output.replace(pattern, "").trim();
        return output;
      };
      const addressElement = document.querySelector('[data-item-id="address"]');
      const phoneElement = document.querySelector('[data-item-id^="phone:tel:"]');
      const name = textFrom("h1.DUwDvf", "h1");
      const category = textFrom("button.DkEaL", 'button[jsaction*="pane.rating.category"]', '[jsaction*="category"]');
      const address = cleanLabel(addressElement?.getAttribute("aria-label") || addressElement?.innerText || "", [/^地址[:：]?\s*/i, /^Address[:：]?\s*/i, /^Địa chỉ[:：]?\s*/i]);
      const phone = cleanLabel(phoneElement?.getAttribute("aria-label") || phoneElement?.innerText || "", [/^電話[:：]?\s*/i, /^Phone[:：]?\s*/i, /^Số điện thoại[:：]?\s*/i]);
      const placeIdMatch = location.href.match(/!1s([^!]+)/);
      return {
        blocked,
        name,
        category,
        address,
        phone,
        mapsUrl: location.href,
        placeId: placeIdMatch ? decodeURIComponent(placeIdMatch[1]) : ""
      };
    }
  });
  const detail = execution?.result || {};
  return { ...detail, ...(coordinateFromUrl(detail.mapsUrl) || {}) };
}

async function waitForPlaceDetail(tabId) {
  const startedAt = Date.now();
  let latest = {};
  while (Date.now() - startedAt < DETAIL_READY_TIMEOUT_MS) {
    if (control.cancelled) throw new Error("__CANCELLED__");
    latest = await extractPlaceDetail(tabId);
    if (latest.blocked) return latest;
    if (latest.name && Number.isFinite(latest.lat) && Number.isFinite(latest.lng)) return latest;
    await waitControlled(750);
  }
  return latest;
}

async function inspectCandidate(detailTabId, url, inputs, results, keywordIndex) {
  await navigate(detailTabId, url, false);
  const state = await pageState(detailTabId);
  if (state.blocked) {
    await stopForVerification(detailTabId, inputs, results, keywordIndex, "detail");
    return { blocked: true };
  }
  const detail = await waitForPlaceDetail(detailTabId);
  if (detail.blocked) {
    await stopForVerification(detailTabId, inputs, results, keywordIndex, "detail");
    return { blocked: true };
  }
  return { blocked: false, detail };
}

async function ensureTabs() {
  const searchWindow = await chrome.windows.create({
    url: "about:blank",
    type: "popup",
    focused: false,
    width: 1400,
    height: 900
  });
  const [searchTab] = await chrome.tabs.query({ windowId: searchWindow.id });
  const detailTab = await chrome.tabs.create({ windowId: searchWindow.id, url: "about:blank", active: false });
  control.searchWindowId = searchWindow.id;
  control.searchTabId = searchTab.id;
  control.detailTabId = detailTab.id;
  return { searchTabId: searchTab.id, detailTabId: detailTab.id };
}

async function closeTabs() {
  const windowId = control.searchWindowId;
  const ids = [control.searchTabId, control.detailTabId].filter(Boolean);
  control.searchWindowId = null;
  control.searchTabId = null;
  control.detailTabId = null;
  if (windowId) await chrome.windows.remove(windowId).catch(() => {});
  else if (ids.length) await chrome.tabs.remove(ids).catch(() => {});
}

async function runSearch(rawInputs, checkpoint = null) {
  const inputs = normalizeInputs(rawInputs);
  const keywords = splitKeywords(inputs.keywords);
  if (!keywords.length) throw new Error("沒有可搜尋的關鍵字");
  const results = Array.isArray(checkpoint?.results) ? checkpoint.results : [];
  const seen = new Set(results.map(resultKey));
  const candidatePools = new Map();
  const processedUrls = new Set();
  const { searchTabId, detailTabId } = await ensureTabs();
  const diagnostics = { candidates: 0, inspected: 0, missingDetail: 0, outsideRadius: 0, duplicates: 0 };

  const centerResult = await resolveCenter(searchTabId, inputs);
  if (centerResult.blocked) {
    await stopForVerification(searchTabId, inputs, results, 0, "center");
    return;
  }
  if (!centerResult.center) {
    throw new Error("Google Maps 無法判定搜尋地區中心，請把城市或區域寫得更完整後重新搜尋");
  }
  const center = centerResult.center;

  for (let keywordIndex = 0; keywordIndex < keywords.length && results.length < inputs.count; keywordIndex++) {
    const keyword = keywords[keywordIndex];
    const remainingKeywords = keywords.length - keywordIndex;
    const fairNeed = Math.ceil((inputs.count - results.length) / remainingKeywords);
    const softTarget = Math.min(inputs.count, results.length + fairNeed);
    const query = [locationText(inputs), keyword].filter(Boolean).join(" ");
    await saveCheckpoint(inputs, results, { keywordIndex, phase: "list", center, status: `正在搜尋「${keyword}」` });
    const candidateResult = await collectCandidateUrls(
      searchTabId,
      query,
      Math.min(500, Math.max(30, fairNeed * 4)),
      inputs,
      results,
      keywordIndex
    );
    candidatePools.set(keyword, candidateResult.urls);
    diagnostics.candidates += candidateResult.urls.length;
    if (candidateResult.blocked) return;

    for (const url of candidateResult.urls) {
      if (results.length >= softTarget) break;
      const normalizedCandidate = normalizeMapsUrl(url);
      if (processedUrls.has(normalizedCandidate)) continue;
      processedUrls.add(normalizedCandidate);
      const inspected = await inspectCandidate(detailTabId, url, inputs, results, keywordIndex);
      if (inspected.blocked) return;
      diagnostics.inspected += 1;
      const detail = inspected.detail;
      if (!detail.name || !Number.isFinite(detail.lat) || !Number.isFinite(detail.lng)) {
        diagnostics.missingDetail += 1;
        continue;
      }
      const distanceKm = haversineKm(center, detail);
      if (distanceKm > inputs.radiusKm) {
        diagnostics.outsideRadius += 1;
        continue;
      }
      const row = {
        keyword,
        name: detail.name,
        category: detail.category || "未提供",
        address: detail.address || "未提供",
        phone: detail.phone || "未提供",
        distanceKm: Number(distanceKm.toFixed(3)),
        lat: detail.lat,
        lng: detail.lng,
        mapsUrl: detail.mapsUrl,
        placeId: detail.placeId || "",
        collectedAt: new Date().toISOString()
      };
      const key = resultKey(row);
      if (seen.has(key)) {
        diagnostics.duplicates += 1;
        continue;
      }
      seen.add(key);
      results.push(row);
      await saveCheckpoint(inputs, results, { keywordIndex, phase: "detail", center, status: `已找到 ${results.length} / ${inputs.count}` });
      await notify(control.sourceTabId, {
        type: "MAPS_STATUS",
        status: `正在搜尋關鍵字「${keyword}」：合計已找到 ${results.length} / ${inputs.count} 家`,
        results
      });
      await waitControlled(DETAIL_INTERVAL_MS);
    }
    if (results.length < inputs.count && keywordIndex < keywords.length - 1) {
      await notify(control.sourceTabId, {
        type: "MAPS_STATUS",
        status: `關鍵字「${keyword}」暫告一段落，12 秒後搜尋下一個關鍵字`,
        results
      });
      await waitControlled(KEYWORD_INTERVAL_MS);
    }
  }

  // 第一輪依關鍵字公平分配；若仍不足，再使用各關鍵字尚未檢查的候選店家補滿合計數量。
  for (let keywordIndex = 0; keywordIndex < keywords.length && results.length < inputs.count; keywordIndex++) {
    const keyword = keywords[keywordIndex];
    for (const url of candidatePools.get(keyword) || []) {
      if (results.length >= inputs.count) break;
      const normalizedCandidate = normalizeMapsUrl(url);
      if (processedUrls.has(normalizedCandidate)) continue;
      processedUrls.add(normalizedCandidate);
      const inspected = await inspectCandidate(detailTabId, url, inputs, results, keywordIndex);
      if (inspected.blocked) return;
      diagnostics.inspected += 1;
      const detail = inspected.detail;
      if (!detail.name || !Number.isFinite(detail.lat) || !Number.isFinite(detail.lng)) {
        diagnostics.missingDetail += 1;
        continue;
      }
      const distanceKm = haversineKm(center, detail);
      if (distanceKm > inputs.radiusKm) {
        diagnostics.outsideRadius += 1;
        continue;
      }
      const row = {
        keyword,
        name: detail.name,
        category: detail.category || "未提供",
        address: detail.address || "未提供",
        phone: detail.phone || "未提供",
        distanceKm: Number(distanceKm.toFixed(3)),
        lat: detail.lat,
        lng: detail.lng,
        mapsUrl: detail.mapsUrl,
        placeId: detail.placeId || "",
        collectedAt: new Date().toISOString()
      };
      const key = resultKey(row);
      if (seen.has(key)) {
        diagnostics.duplicates += 1;
        continue;
      }
      seen.add(key);
      results.push(row);
      await saveCheckpoint(inputs, results, { keywordIndex, phase: "fill", center, status: `補足結果中：${results.length} / ${inputs.count}` });
      await notify(control.sourceTabId, {
        type: "MAPS_STATUS",
        status: `正在用所有關鍵字補足合計數量：已找到 ${results.length} / ${inputs.count} 家`,
        results
      });
      await waitControlled(DETAIL_INTERVAL_MS);
    }
  }

  const finalResults = results.slice(0, inputs.count);
  await chrome.storage.local.set({
    mapsSearchCheckpoint: null,
    mapsLastResults: finalResults,
    mapsLastStatus: finalResults.length >= inputs.count
      ? `完成，共找到 ${finalResults.length} 家店`
      : `Google Maps 已沒有更多符合條件的不重複店家，共 ${finalResults.length} 家`,
    mapsLastDiagnostics: diagnostics
  });
  await notify(control.sourceTabId, {
    type: "MAPS_RESULTS",
    results: finalResults,
    requested: inputs.count,
    exhausted: finalResults.length < inputs.count,
    diagnostics
  });
}

async function start(rawInputs, sourceTabId, checkpoint = null) {
  control.active = true;
  control.cancelled = false;
  control.blocked = false;
  control.sourceTabId = sourceTabId;
  try {
    if (checkpoint && (control.searchTabId || control.detailTabId)) await closeTabs();
    await runSearch(rawInputs, checkpoint);
  } catch (error) {
    if (error.message === "__CANCELLED__") return;
    const { mapsSearchCheckpoint } = await chrome.storage.local.get("mapsSearchCheckpoint");
    await notify(sourceTabId, {
      type: "MAPS_ERROR",
      status: `搜尋失敗：${error.message}`,
      resumable: Boolean(mapsSearchCheckpoint)
    });
  } finally {
    control.active = false;
    if (!control.blocked) await closeTabs();
  }
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "START_MAPS_SEARCH") {
    if (control.active) {
      notify(sender.tab?.id, { type: "MAPS_STATUS", status: "目前已有一個店家搜尋工作正在執行" });
      return true;
    }
    const inputs = normalizeInputs(message.inputs);
    chrome.storage.local.remove(["mapsSearchCheckpoint", "mapsLastResults", "mapsLastStatus"])
      .then(() => start(inputs, sender.tab?.id));
    return true;
  }
  if (message?.type === "RESUME_MAPS_SEARCH") {
    if (control.active) return true;
    chrome.storage.local.get("mapsSearchCheckpoint").then(({ mapsSearchCheckpoint }) => {
      if (!mapsSearchCheckpoint) {
        notify(sender.tab?.id, { type: "MAPS_ERROR", status: "沒有可繼續的地圖搜尋進度", resumable: false });
        return;
      }
      start(mapsSearchCheckpoint.inputs, sender.tab?.id, mapsSearchCheckpoint);
    });
    return true;
  }
  if (message?.type === "RESET_MAPS_SEARCH") {
    control.cancelled = true;
    control.blocked = false;
    closeTabs();
    chrome.storage.local.remove(["mapsSearchCheckpoint", "mapsLastResults", "mapsLastStatus"]);
    return true;
  }
});

