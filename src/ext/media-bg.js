// "Save to CMMNS" in the right-click menu on any image, GIF, video or audio, and the popup's
// "Save media from this page". Either click lets CMMNS read the current tab once
// (activeTab): media-scan.js lists what the page loaded, and the save page opens with that list.
// Nothing is fetched here; the save page fetches only after the user picks a collection and clicks.
(() => {
  "use strict";
  const MENU = "pb-save-media";
  const jobs = {};   // fallback where storage.session is missing

  function menus() {
    if (!chrome.contextMenus) return;
    chrome.contextMenus.removeAll(() => {
      if (globalThis.PBQuickBg) PBQuickBg.create();   // Download, Download as GIF, Copy, Copy link come first
      chrome.contextMenus.create({ id: MENU, title: "Save to CMMNS", contexts: ["image", "video", "audio"] }, () => void chrome.runtime.lastError);
    });
  }
  chrome.runtime.onInstalled.addListener(menus);
  if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(menus);

  async function scanTab(tab, target, frameId, scrollSteps = 0) {
    const run = async (frameIds) => {
      const where = { tabId: tab.id, ...(frameIds ? { frameIds } : {}) };
      await chrome.scripting.executeScript({ target: where, files: ["media-scan.js"] });
      const [r] = await chrome.scripting.executeScript({
        target: where,
        func: (t, steps) => (steps > 0 && globalThis.PBMediaScan.scrollAndScan ? globalThis.PBMediaScan.scrollAndScan(steps) : globalThis.PBMediaScan.scan(t)),
        args: [target || null, scrollSteps || 0],
      });
      return r && r.result;
    };
    try { return await run(frameId ? [frameId] : null); } catch (e) {
      if (frameId) { try { return await run(null); } catch { /* fall through to the address only */ } }
      console.warn("[cmmns] could not read the page's media", e);
      return { page: tab.url || null, title: tab.title || null, items: [], streams: [], error: "CMMNS could not read this page. Browser pages and the extension stores cannot be read." };
    }
  }

  // Keeps the scan for the save page and opens it. Returns the job id.
  async function open(tab, target, mediaType, frameId) {
    const scan = await scanTab(tab, target, frameId, 0);
    if (target && !/^blob:/.test(target) && !scan.items.some((i) => i.url === target)) scan.items.unshift({ kind: mediaType || null, url: target, protected: null, streams: [] });
    const id = String(Date.now()), job = { ...scan, tabId: tab.id, target: target || null, mediaType: mediaType || null };
    if (chrome.storage.session) await chrome.storage.session.set({ ["pb.save." + id]: job }); else jobs[id] = job;
    await chrome.tabs.create({ url: chrome.runtime.getURL("save.html#" + id), index: tab.index + 1 });
    return id;
  }

  // "Save to CMMNS" from the hover control (quick-hover-bg.js) opens the same save page.
  globalThis.PBSaveToDaylight = open;

  if (chrome.contextMenus) chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== MENU || !tab) return;
    open(tab, info.srcUrl, info.mediaType, info.frameId).catch((e) => console.error("[cmmns] save to CMMNS failed", e));
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === "pb-media-scan" && msg.tab) { open(msg.tab, null, null, 0).then((id) => sendResponse({ id }), (e) => sendResponse({ error: String(e) })); return true; }
    if (msg && msg.type === "pb-media-rescan-scroll" && msg.tabId != null) {
      chrome.tabs.get(msg.tabId)
        .then((tab) => scanTab(tab, null, 0, Math.min(24, Math.max(4, Number(msg.steps) || 10))))
        .then((scan) => sendResponse({ ok: true, scan }), (e) => sendResponse({ error: String(e && e.message || e) }));
      return true;
    }
    if (msg && msg.type === "pb-save-get") {
      const key = "pb.save." + msg.id;
      (chrome.storage.session ? chrome.storage.session.get(key).then((g) => g[key]) : Promise.resolve(jobs[msg.id])).then((j) => sendResponse(j || null));
      return true;
    }
    return false;
  });
})();
