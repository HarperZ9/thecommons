// The right-click entries Download, Download as GIF, Copy, Copy link and Copy with caption, and
// the browser download each one asks for. A click lets CMMNS read the clicked tab once (activeTab): the
// in-page scripts (quick-*.js) find the media under the pointer and make the file; this worker
// hands addresses to chrome.downloads, which saves to the Downloads folder without a dialog unless
// "Always ask where to save" is on. Protected media references are kept in the collections store.
globalThis.PBQuickBg = (() => {
  "use strict";
  const PAGE = ["quick-toast.js", "quick-resolve.js", "quick-instagram.js", "quick-sites.js", "quick-stream.js", "quick-gif.js", "quick-saved.js", "quick-handoff.js", "quick-fetch.js", "quick-save.js", "quick-capture.js", "capture-sites.js", "full-capture.js", "quick-copy.js", "page-capture.js", "quick-text.js"];
  const ITEMS = [
    ["pb-dl", "Download", ["image", "video", "audio"]],
    ["pb-dl-here", "Download media here", ["page", "link", "frame"]],
    ["pb-dl-all-page", "Download all media & study this page", ["page", "image", "video", "audio", "link", "frame"]],
    ["pb-page", "Save page", ["page", "link", "frame", "selection"]],
    ["pb-capture", "Capture as evidence", ["image", "video", "audio", "page", "link", "frame"]],
    ["pb-study", "Study", ["image", "video", "audio", "page", "link", "frame", "selection"]],
    ["pb-note", "Save as note", ["page", "link", "frame", "selection"]],
    ["pb-card", "Save as card", ["page", "link", "frame", "selection"]],
    ["pb-dl-gif", "Download as GIF", ["image", "video"]],
    ["pb-copy", "Copy", ["image", "video", "page", "link", "frame"]],
    ["pb-copy-link", "Copy link", ["image", "video", "audio", "page", "link", "frame"]],
    ["pb-copy-caption", "Copy with caption", ["image", "video", "page", "link", "frame", "selection"]],
  ];
  const pending = new Map();   // download id or address -> { fixExt, filename }

  function create() {
    for (const [id, title, contexts] of ITEMS) chrome.contextMenus.create({ id, title, contexts }, () => void chrome.runtime.lastError);
  }

  async function inject(tabId, frameId) {
    const target = { tabId, ...(frameId ? { frameIds: [frameId] } : {}) };
    const [has] = await chrome.scripting.executeScript({ target, func: () => [!!globalThis.PB, !!globalThis.PBQuickSave] });
    const [pb, quick] = (has && has.result) || [false, false];
    if (!pb) await chrome.scripting.executeScript({ target, files: ["core.bundle.js"] });
    if (!quick) await chrome.scripting.executeScript({ target, files: PAGE });
    return target;
  }

  async function onClick(info, tab) {
    const id = info.menuItemId;
    if (!tab || !ITEMS.some(([x]) => x === id)) return;
    if (id === "pb-dl-all-page") {
      if (globalThis.PBSaveToDaylight) PBSaveToDaylight(tab, null, null, 0).catch((e) => console.error("[cmmns] download all page failed", e));
      return;
    }
    // Source-protection mode: no download from a host. The page is told why, never left silent.
    if (!/copy-(link|caption)$|^pb-(note|card|page)$/.test(id) && !(id === "pb-study" && info.selectionText) && (await settings()).protection) { chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [PROTECTED_SAVE], func: (t) => alert(t) }).catch(() => {}); return; }
    try {
      const target = await inject(tab.id, info.frameId);
      const args = { srcUrl: info.srcUrl || null, linkUrl: info.linkUrl || null, asGif: id === "pb-dl-gif", study: id === "pb-study", capture: id === "pb-capture", copy: id === "pb-copy", link: id === "pb-copy-link", caption: id === "pb-copy-caption",
        selection: info.selectionText || null, text: id === "pb-note" ? "note" : id === "pb-card" ? "card" : id === "pb-page" ? "page" : null };
      await chrome.scripting.executeScript({ target, args: [args], func: (a) => {
        // Text: a selection, a note or card of the post under the pointer, or a caption with no media.
        if (a.text) return PBQuickText.run(a.text, a).then(() => true);
        if (a.selection && (a.study || a.caption)) return PBQuickText.run(a.study ? "study" : "caption", a).then(() => true);
        if (a.caption && !a.srcUrl && !PBQuickResolve.resolve(a)) return PBQuickText.run("caption", a).then(() => true);
        if (a.copy || a.link || a.caption) return PBQuickCopy.copy(PBQuickResolve.resolve(a), { link: a.link, caption: a.caption }).then(() => true);
        PBQuickSave.fromMenu(a);
        return true;
      } });
    } catch (e) {
      console.warn("[cmmns] could not read the page for the download", e);
      // Browser pages and extension stores cannot be read; a picture's own address still downloads.
      if (id === "pb-dl" && info.srcUrl && /^https?:/.test(info.srcUrl)) download({ url: info.srcUrl, filename: null, fixExt: true }).catch(() => {});
    }
  }

  const PROTECTED_SAVE = "Source protection is on, so CMMNS did not download this: the request would tell the host. Use your browser's own Save as, and add the file to your case.";

  async function settings() {
    const k = PB.SETTINGS_KEY;
    try { return PB.normalizeSettings((await chrome.storage.local.get(k))[k]); } catch { return PB.normalizeSettings(null); }
  }

  // Starts a browser download. { url, filename, site, fixExt } -> { id }. The file goes to
  // "<save folder>/<site>/<name>" inside Downloads, so thousands of saves stay in one tree.
  async function download({ url, filename: name, site, fixExt, study = false, overwrite = false, library = null, subfolder = null, noSaveAs = false }) {
    if (!chrome.downloads) throw new Error("This browser did not give CMMNS the downloads permission.");
    const s = await settings();
    if (s.protection && /^https?:/i.test(url)) throw new Error(PROTECTED_SAVE);
    // Study saves go to "<save folder>/study/<site>/"; the reference library reads them first.
    const conflict = overwrite ? "overwrite" : "uniquify";
    const filename = name ? PB.savePath(s, site, study, library, subfolder) + name.replace(/[\\/]/g, "-") : null;
    const opts = { url, saveAs: noSaveAs ? false : !!s.mediaAskWhere && !overwrite, conflictAction: conflict, ...(filename ? { filename } : {}) };
    pending.set(url, { fixExt: !!fixExt, filename, conflict });
    const id = await chrome.downloads.download(opts);
    if (id === undefined) throw new Error((chrome.runtime.lastError && chrome.runtime.lastError.message) || "The browser refused the download.");
    pending.set(id, pending.get(url));
    pending.delete(url);
    setTimeout(() => pending.delete(id), 600000);
    // The name the browser wrote, which "uniquify" may have changed: the caller lists it in the sidecar.
    // A download the browser stopped before naming it is an error the page shows, never a success.
    const written = await writtenName(id, opts.saveAs ? 600000 : 30000);
    if (written.error) throw new Error(stopped(written.error));
    return { id, filename: written.name || (filename ? PB.fileBase(filename) : null), confirmed: !!written.name };
  }

  // The browser's reason for stopping a download, in words (chrome.downloads InterruptReason).
  const REASONS = { NETWORK_FAILED: "the connection failed", NETWORK_TIMEOUT: "the connection timed out", NETWORK_DISCONNECTED: "the connection dropped",
    SERVER_FORBIDDEN: "the site refused it (403)", SERVER_UNAUTHORIZED: "the site asked for a sign-in", SERVER_BAD_CONTENT: "the site sent no file",
    SERVER_FAILED: "the site failed to send it", FILE_ACCESS_DENIED: "the save folder cannot be written", FILE_NO_SPACE: "the disk is full",
    FILE_NAME_TOO_LONG: "the file name is too long", FILE_BLOCKED: "the browser blocked the file", USER_CANCELED: "it was cancelled" };
  const stopped = (why) => `The browser stopped the download: ${REASONS[why] || String(why).toLowerCase().replace(/_/g, " ")}.`;

  // With "uniquify" a name already taken becomes "name (1).jpg". The final path is read back from
  // the browser (downloads.search, or the filename change Chrome reports once it has chosen), so a
  // sidecar never names another post's file. Resolves to { name } (null when none came in time), or
  // { error } with the browser's reason when it stopped the download before naming it.
  function writtenName(id, wait) {
    if (!chrome.downloads.search) return Promise.resolve({ name: null });
    return new Promise((resolve) => {
      let done = false;
      const finish = (path, error = null) => {
        if (done) return;
        done = true; clearTimeout(timer);
        if (chrome.downloads.onChanged) chrome.downloads.onChanged.removeListener(changed);
        resolve(error ? { error } : { name: path ? PB.fileBase(path) : null });
      };
      const look = () => Promise.resolve(chrome.downloads.search({ id })).then((items) => {
        const it = items && items[0];
        if (it && it.state === "interrupted") finish(null, it.error || "INTERRUPTED");
        else if (it && it.filename) finish(it.filename);
      }, () => {});
      const changed = (d) => {
        if (!d || d.id !== id) return;
        if (d.state || d.error) look();
        else if (d.filename && d.filename.current) finish(d.filename.current);
      };
      const timer = setTimeout(() => finish(null), wait);
      if (chrome.downloads.onChanged) chrome.downloads.onChanged.addListener(changed);
      look();
    });
  }

  // Chrome only. While any extension listens here, Chrome drops the name passed to download(), so
  // every download this file started gets its name again here; when the type was guessed from the
  // address, the server's real type decides the extension. Firefox keeps the name it was given.
  function onFilename(item, suggest) {
    const p = pending.get(item.id) || pending.get(item.url) || pending.get(item.finalUrl);
    if (!p || !p.filename) return;
    const ext = p.fixExt ? PB.downloadExt(item.mime) : null;
    suggest({ filename: ext ? p.filename.replace(/\.[a-z0-9]{1,5}$/i, "") + "." + ext : p.filename, conflictAction: p.conflict || "uniquify" });
  }

  // Bytes the page made, saved through the worker's own address: a blob address where the worker has
  // one (Firefox's background page), else a data: address (Chrome's service worker; under 2 MB).
  async function fromBytes({ bytes, mime, filename, site, study, overwrite, library, subfolder = null, noSaveAs = false }) {
    const b = Uint8Array.from(bytes || []);
    let url;
    if (typeof URL.createObjectURL === "function") url = URL.createObjectURL(new Blob([b], { type: mime }));
    else {
      if (b.length > 1900000) throw new Error("The browser could not save this file from the page, and it is too large to pass on.");
      let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
      url = `data:${mime || "application/octet-stream"};base64,${btoa(s)}`;
    }
    return download({ url, filename, site, study, overwrite, library, subfolder, noSaveAs });
  }

  // Highest numeric sequence index among previously downloaded manifest-*.jsonl files.
  async function maxManifestSeq() {
    if (!chrome.downloads || !chrome.downloads.search) return { maxSeq: 0 };
    try {
      const items = await Promise.resolve(chrome.downloads.search({ filenameRegex: "manifest.*\\.jsonl$" }));
      let maxSeq = 0;
      for (const it of items || []) {
        const n = PB.parseManifestSeq ? PB.parseManifestSeq(it && it.filename) : 0;
        if (n > maxSeq) maxSeq = n;
      }
      return { maxSeq };
    } catch { return { maxSeq: 0 }; }
  }

  // A protected item's reference: kept on the "Protected references" moodboard with its label.
  async function reference(ref, thumbs) {
    const boards = await PBMediaStore.boards();
    const board = boards.find((b) => b.name === "Protected references") || (await PBMediaStore.newBoard("Protected references"));
    let kept = 0;
    for (const t of thumbs.slice(0, 4)) {
      const bytes = Uint8Array.from(atob(t.b64), (c) => c.charCodeAt(0));
      const sha256 = await PB.mediaSha256(bytes), mime = PB.sniffMime(bytes) || "image/jpeg";
      const rec = { ...PB.savedRecord({ bytes: bytes.length, mime, url: t.url, page: ref.page, pageTitle: ref.title }, { sha256, collection: { type: "moodboard", id: board.id }, tags: ["protected source", "reference"], note: `${ref.label} ${ref.reason || ""}`.trim() }), reference: ref };
      await PBMediaStore.put(rec, new Blob([bytes], { type: mime }));
      kept++;
    }
    if (!kept) {
      const sha256 = await PB.mediaSha256(new TextEncoder().encode(JSON.stringify(ref)));
      const rec = { ...PB.savedRecord({ bytes: 0, mime: "text/uri-list", url: ref.page, page: ref.page, pageTitle: ref.title }, { sha256, collection: { type: "moodboard", id: board.id }, tags: ["protected source", "reference"], note: `${ref.label} ${ref.reason || ""}`.trim() }), kind: "image", reference: ref };
      await PBMediaStore.put(rec, new Blob([JSON.stringify(ref, null, 2)], { type: "application/json" }));
    }
    return { board: board.name, kept };
  }

  function freshFiles() {
    const manifest = chrome.runtime.getManifest();
    const cs = (manifest.content_scripts || []).find((c) => Array.isArray(c.js) && c.js.includes("quick-inline.js"));
    const mjs = (cs && cs.js) || [];
    const want = new Set([
      "core.bundle.js", "guard.js", "settings.js", ...PAGE,
      "yt-reference.js", "yt-full.js", "quick-inline.js", "quick-hover-ui.js", "quick-hover.js",
      "library.js", "library-ui.js", "likes.js", "likes-ui.js", "discord-ui.js",
    ]);
    // Preserve exact manifest load order (including optional scroll scripts when present in this build).
    const ordered = mjs.filter((f) => want.has(f) || /-scroll\.js$/.test(f));
    for (const f of want) if (!ordered.includes(f)) ordered.push(f);
    return ordered;
  }

  async function ensureFreshTab(tabId) {
    const files = freshFiles();
    await chrome.scripting.executeScript({ target: { tabId }, files });
  }

  async function refreshOpenTabs() {
    const sites = (chrome.runtime.getManifest().content_scripts || []).filter((c) => c.js.includes("quick-inline.js")).flatMap((c) => c.matches);
    const tabs = await chrome.tabs.query({ url: sites }).catch(() => []);
    const files = freshFiles();
    for (const t of tabs) chrome.scripting.executeScript({ target: { tabId: t.id }, files }).catch(() => {});
  }

  function onMessage(msg, sender, sendResponse) {
    if (!msg) return false;
    if (msg.type === "pb-discord-open" && msg.tabId != null) {
      chrome.tabs.sendMessage(msg.tabId, { type: "pb-discord-toggle", open: true, tab: msg.tab || "channel" })
        .catch(async () => {
          await ensureFreshTab(msg.tabId);
          return chrome.tabs.sendMessage(msg.tabId, { type: "pb-discord-toggle", open: true, tab: msg.tab || "channel" });
        })
        .then((r) => sendResponse(r || { ok: true }), (e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.type === "pb-wake-tab" && msg.tabId != null) {
      ensureFreshTab(msg.tabId).then(() => sendResponse({ ok: true }), (e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.type === "pb-quick-page-study" && msg.tabId != null) {
      inject(msg.tabId, 0)
        .then((target) => chrome.scripting.executeScript({ target, func: () => PBQuickText.run("page", { study: true }).then(() => ({ ok: true })) }))
        .then(() => sendResponse({ ok: true }), (e) => sendResponse({ error: e.message }));
      return true;
    }
    if (!sender.tab) return false;
    if (msg.type === "pb-qs-bytes") { fromBytes(msg).then(sendResponse, (e) => sendResponse({ error: e.message })); return true; }
    if (msg.type === "pb-qs-download") { download(msg).then(sendResponse, (e) => sendResponse({ error: e.message })); return true; }
    if (msg.type === "pb-qs-max-manifest-seq") { maxManifestSeq().then(sendResponse, () => sendResponse({ maxSeq: 0 })); return true; }
    if (msg.type === "pb-qs-reference") { reference(msg.ref, msg.thumbs || []).then(sendResponse, (e) => sendResponse({ error: e.message })); return true; }
    return false;
  }

  chrome.runtime.onInstalled.addListener((d) => { if (d.reason === "update" || d.reason === "install") refreshOpenTabs(); });
  if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(() => { refreshOpenTabs(); });

  if (chrome.contextMenus) chrome.contextMenus.onClicked.addListener((info, tab) => { onClick(info, tab); });
  if (chrome.downloads && chrome.downloads.onDeterminingFilename) chrome.downloads.onDeterminingFilename.addListener(onFilename);
  chrome.runtime.onMessage.addListener(onMessage);
  return Object.freeze({ create, download, onClick, reference, inject, settings, freshFiles, ensureFreshTab });
})();
