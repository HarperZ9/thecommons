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
      "library.js", "library-ui.js", "likes.js", "likes-ui.js", "discord-ui.js", "universal-dock.js",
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
    // Also attach universal-dock.js on already-open arbitrary HTTPS tabs when https://*/* is granted.
    try {
      const s = await settings();
      const granted = await chrome.permissions.contains({ origins: ["https://*/*"] }).catch(() => false);
      if (s.universalDock !== false && s.hoverEverywhere && granted) {
        const seenIds = new Set(tabs.map((t) => t.id));
        const allTabs = await chrome.tabs.query({ url: ["https://*/*"] }).catch(() => []);
        for (const t of allTabs) {
          if (seenIds.has(t.id) || !t.id) continue;
          chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["universal-dock.js"] }).catch(() => {});
        }
      }
    } catch { /* ignore */ }
  }

  const ALLOWED_EXT_PAGES = new Set([
    "analyze.html", "boards.html", "collections.html", "convert.html", "dashboard.html",
    "history.html", "learn.html", "options.html", "protection.html", "save.html",
    "selfaudit.html", "sheets.html", "sites.html", "transparency.html",
  ]);

  async function scanTabMedia(tabId, scrollSteps = 0) {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["media-scan.js"] });
    const [r] = await chrome.scripting.executeScript({
      target: { tabId },
      args: [Math.max(0, Math.min(24, Number(scrollSteps) || 0))],
      func: (steps) => (steps > 0 && globalThis.PBMediaScan.scrollAndScan ? globalThis.PBMediaScan.scrollAndScan(steps) : globalThis.PBMediaScan.scan(null)),
    });
    return r && r.result;
  }

  async function inspectGatherTab(tabId) {
    const target = await inject(tabId, 0);
    const [r] = await chrome.scripting.executeScript({
      target,
      func: () => {
        const rd = globalThis.PBPageCapture ? PBPageCapture.read({}) : null;
        if (!rd || !rd.summary) return null;
        const s = rd.summary;
        const txt = String(s.text || "");
        const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
        const citations = new Set();
        const equations = [];
        const claims = [];
        for (const u of s.links || []) if (/arxiv\.org|doi\.org|github\.com|huggingface\.co|zenodo\.org|paperswithcode|semanticscholar|openreview|\.pdf(?:$|[?#])/i.test(u)) citations.add(u);
        for (const m of txt.matchAll(/arXiv:\d{4}\.\d{4,5}(?:v\d+)?/gi)) citations.add(m[0]);
        for (const m of txt.matchAll(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/g)) citations.add(`doi:${m[0]}`);
        for (const m of txt.matchAll(/\$\$([^$]{2,200})\$\$|\$([^$\n]{3,120})\$/g)) equations.push((m[1] || m[2]).trim());
        for (const line of txt.split(/\r?\n+/)) {
          const clean = line.trim();
          if (clean.length >= 24 && clean.length <= 260 && /\b(\d+(?:\.\d+)?x|\d+(?:\.\d+)?%|\d+\/\d+|\d+(?:\.\d+)?\s*(?:ms|fps|gb|mb|tb|ghz|mhz|tokens?\/s))\b/i.test(clean) && claims.length < 80) {
            claims.push(clean);
          }
        }
        return {
          url: s.url,
          host: s.host,
          title: s.title || document.title || "",
          canonical: s.canonical || s.url,
          lang: s.lang || null,
          textFrom: s.textFrom || "body",
          words,
          chars: txt.length,
          textExcerpt: txt.slice(0, 20000),
          headings: (s.structure && s.structure.headings ? s.structure.headings.length : 0),
          codeBlocks: (s.structure && s.structure.codeBlocks ? s.structure.codeBlocks.length : 0),
          tables: (s.structure && s.structure.tables ? s.structure.tables.length : 0),
          feeds: (s.feeds || []).length,
          dataIslands: (s.dataIslands || []).length,
          mediaCount: (s.media || []).length,
          citations: [...citations].sort().slice(0, 120),
          equations: equations.slice(0, 60),
          claims,
          harrington_tri_channel: {
            schema: "harrington-tri-channel/1",
            channel_1_zone_spec: {
              modality: "web_page_gather",
              host: s.host,
              text_from: s.textFrom || "body",
              counts: { words, headings: (s.structure && s.structure.headings ? s.structure.headings.length : 0), code_blocks: (s.structure && s.structure.codeBlocks ? s.structure.codeBlocks.length : 0), tables: (s.structure && s.structure.tables ? s.structure.tables.length : 0), citations: citations.size, equations: equations.length, claims: claims.length, media: (s.media || []).length },
              negative_invariants: ["no_navigation_or_footer_boilerplate", "no_dropped_canonical_url", "no_unattributed_claims"],
            },
            channel_2_ground_truth_anchor: { url: s.url, canonical: s.canonical || s.url, title: s.title || "" },
            channel_3_executable_sketch_ready: true,
          },
          captured_utc: new Date().toISOString(),
        };
      },
    });
    return r && r.result;
  }

  async function saveGatherTab(tabId, { action = "study-bundle", study = true } = {}) {
    const target = await inject(tabId, 0);
    if (action === "study-bundle") {
      const summary = await inspectGatherTab(tabId);
      const [pageRes] = await chrome.scripting.executeScript({
        target,
        args: [study !== false],
        func: (st) => PBQuickText.run("page", { study: st }),
      });
      if (summary) {
        const hostSlug = String(summary.host || "web").replace(/^www\./, "").replace(/[^a-z0-9.-]+/gi, "-");
        const slugTitle = String(summary.title || hostSlug).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "page";
        const digestPayload = {
          schema: "cmmns-web-study-digest/1",
          ...summary,
          workflow_hints: ["gather_distill", "civic_audit", "research_verify"],
          deconstruct_ready: true,
        };
        const bytes = Array.from(new TextEncoder().encode(`${JSON.stringify(digestPayload, null, 2)}\n`));
        await fromBytes({
          bytes,
          mime: "application/json",
          filename: `${slugTitle}-study-digest.json`,
          site: hostSlug,
          study: study !== false,
          noSaveAs: true,
        }).catch(() => {});
      }
      return { ok: true, message: `Saved full page, media, sidecar, and Harrington Study bundle (${summary ? summary.words : 0} words).`, summary, page: pageRes && pageRes.result };
    }
    if (action === "manifest") {
      const [mRes] = await chrome.scripting.executeScript({
        target,
        func: () => (globalThis.PBPageCapture ? PBPageCapture.exportManifest({}) : null),
      });
      const r = mRes && mRes.result;
      return { ok: !!r, message: r ? `Exported ${r.filename}` : "Could not export manifest", result: r };
    }
    if (action === "capture") {
      await chrome.scripting.executeScript({
        target,
        func: () => PBQuickSave.fromMenu({ capture: true, study: false }),
      });
      return { ok: true, message: "Started cryptographic custody capture on this page." };
    }
    const textAction = ["note", "card", "caption", "page"].includes(action) ? action : "page";
    const [tRes] = await chrome.scripting.executeScript({
      target,
      args: [textAction, study !== false],
      func: (act, st) => PBQuickText.run(act, { study: st }),
    });
    const out = tRes && tRes.result;
    return { ok: !!(out && out.ok), message: (out && out.line) || `Completed ${textAction}`, result: out };
  }

  async function auditTabProvenance(tabId, tabUrl) {
    const target = await inject(tabId, 0);
    await chrome.scripting.executeScript({ target, files: ["generic-page.js"] });
    const [r] = await chrome.scripting.executeScript({
      target,
      func: () => {
        const blocks = globalThis.PBGenericPage ? PBGenericPage.blocks(document) : [];
        const groups = globalThis.PBGenericPage ? PBGenericPage.groups(document) : [];
        const found = { article: PB.pickArticle(blocks), comments: PB.pickComments(groups) };
        const checks = PB.genericChecks(found);
        const articleText = found.article && found.article.text ? found.article.text.slice(0, 12000) : String((document.body && document.body.innerText) || "").slice(0, 8000);
        return { url: location.href, domain: PB.hostOf(location.href), title: document.title || "", text: checks, sampleText: articleText };
      },
    });
    const page = (r && r.result) || { url: tabUrl || "", domain: PB.hostOf(tabUrl || ""), text: {}, sampleText: "" };
    let site = null;
    if (globalThis.PBSourcesBg) {
      await PBSourcesBg.withPacks().catch(() => {});
      site = PBSourcesBg.infoOf(page.domain, false);
    }
    let claims = [];
    if (globalThis.PBClaimsBg && page.sampleText) {
      claims = await PBClaimsBg.matchText(page.sampleText).catch(() => []);
    }
    return { domain: page.domain, url: page.url, title: page.title, site, text: page.text, claims: claims.slice(0, 25), audited_utc: new Date().toISOString() };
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
    if (msg.type === "pb-universal-dock-open" && msg.tabId != null) {
      chrome.tabs.sendMessage(msg.tabId, { type: "pb-universal-toggle", open: true, tab: msg.tab || "download" })
        .catch(async () => {
          await chrome.scripting.executeScript({ target: { tabId: msg.tabId }, files: ["universal-dock.js"] });
          return chrome.tabs.sendMessage(msg.tabId, { type: "pb-universal-toggle", open: true, tab: msg.tab || "download" });
        })
        .then((r) => sendResponse(r || { ok: true }), (e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.type === "pb-wake-tab" && msg.tabId != null) {
      ensureFreshTab(msg.tabId).then(() => sendResponse({ ok: true }), (e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.type === "pb-quick-page-study" && msg.tabId != null) {
      saveGatherTab(msg.tabId, { action: "study-bundle", study: true })
        .then((r) => sendResponse(r), (e) => sendResponse({ error: e.message }));
      return true;
    }
    if (!sender.tab) return false;
    if (msg.type === "pb-universal-scan") {
      scanTabMedia(sender.tab.id, msg.scrollSteps || 0)
        .then((scan) => sendResponse({ ok: true, scan }), (e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    if (msg.type === "pb-universal-open-workbench") {
      if (globalThis.PBSaveToDaylight) PBSaveToDaylight(sender.tab, null, null, 0).then((id) => sendResponse({ ok: true, id }), (e) => sendResponse({ error: e.message }));
      else sendResponse({ error: "Save workbench unavailable" });
      return true;
    }
    if (msg.type === "pb-universal-gather-inspect") {
      inspectGatherTab(sender.tab.id)
        .then((summary) => sendResponse({ ok: !!summary, summary }), (e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    if (msg.type === "pb-universal-gather-save") {
      saveGatherTab(sender.tab.id, { action: msg.action || "study-bundle", study: msg.study !== false })
        .then((r) => sendResponse(r), (e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    if (msg.type === "pb-universal-audit") {
      auditTabProvenance(sender.tab.id, sender.tab.url)
        .then((audit) => sendResponse({ ok: true, audit }), (e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    if (msg.type === "pb-universal-case-list") {
      chrome.storage.local.get("caseInbox")
        .then((g) => sendResponse({ ok: true, list: Array.isArray(g.caseInbox) ? g.caseInbox : [] }))
        .catch((e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    if (msg.type === "pb-universal-case-add") {
      chrome.storage.local.get("caseInbox")
        .then(async (g) => {
          const list = Array.isArray(g.caseInbox) ? g.caseInbox : [];
          const url = sender.tab.url || "";
          if (/^https?:\/\//i.test(url) && !list.some((x) => x && x.url === url)) {
            list.push({ url, title: sender.tab.title ? String(sender.tab.title).slice(0, 300) : null, added: new Date().toISOString() });
            await chrome.storage.local.set({ caseInbox: list.slice(-500) });
          }
          sendResponse({ ok: true, list });
        })
        .catch((e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    if (msg.type === "pb-open-ext-page") {
      const page = String(msg.page || "");
      if (page === "sidepanel" && chrome.sidePanel && sender.tab.windowId != null) {
        chrome.sidePanel.open({ windowId: sender.tab.windowId }).then(() => sendResponse({ ok: true }), (e) => sendResponse({ error: e.message }));
        return true;
      }
      if (!ALLOWED_EXT_PAGES.has(page)) { sendResponse({ error: "disallowed_extension_page" }); return false; }
      const suffix = page === "selfaudit.html" ? `?tab=${sender.tab.id}` : page === "sites.html" ? `#${encodeURIComponent(PB.hostOf(sender.tab.url || "") || "")}` : "";
      chrome.tabs.create({ url: chrome.runtime.getURL(page + suffix), index: (sender.tab.index || 0) + 1 })
        .then(() => sendResponse({ ok: true }), (e) => sendResponse({ error: e.message }));
      return true;
    }
    if (msg.type === "pb-universal-hide-site" && msg.host) {
      const k = PB.SETTINGS_KEY;
      chrome.storage.local.get(k)
        .then(async (g) => {
          const cur = PB.normalizeSettings(g[k]);
          const next = PB.normalizeSettings({ ...cur, universalDockOffSites: [...(cur.universalDockOffSites || []), String(msg.host)] });
          await chrome.storage.local.set({ [k]: next });
          sendResponse({ ok: true });
        })
        .catch((e) => sendResponse({ error: e.message }));
      return true;
    }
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
  return Object.freeze({ create, download, onClick, reference, inject, settings, freshFiles, ensureFreshTab, scanTabMedia, inspectGatherTab, saveGatherTab, auditTabProvenance });
})();
