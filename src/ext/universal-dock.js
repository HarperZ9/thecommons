// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// Universal All-Website Top-Layer Commons Suite & Commons -> Gather -> Distill Dock.
// Runs lightly on any http/https page inside a top-layer popover="manual" closed Shadow DOM
// (never clipped by site CSS or modals, zero heavy bundle loaded until the user opens the drawer).
// Exposes four integrated tabs on every website:
//   1. Download All (deep shadow/srcset/lazy/video/PDF/3D/dataset scan, auto-scroll re-scan, bulk download, workbench)
//   2. Gather -> Distill (structural page decomposition, citations/equations/claims, full study + Harrington bundle, note/card/evidence)
//   3. Provenance & Tools (site ownership, rhetoric/persuasion/machine checks, offline 6 MB fact-check claims, case inbox, all 15 workbenches)
//   4. MCP Relay (opt-in 127.0.0.1:19989 browser relay toggle, status, and instant kill switch)
globalThis.PBUniversalDock = (() => {
  "use strict";
  if (window.top !== window) return null;
  const hostName = String(location.hostname || "").toLowerCase().replace(/^www\./, "");
  // Discord already mounts the specialized PBDiscordUi archiver with an integrated Tools & Study tab.
  if (/(^|\.)discord\.com$/.test(hostName)) return null;
  if (!/^https?:$/i.test(location.protocol)) return null;

  for (const old of document.querySelectorAll("daylight-universal-dock")) old.remove();

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const SAVED_KEY = "pb.universal.saved.v1";

  const CSS = `
:host { all: initial; position: fixed !important; inset: auto !important; left: 0; top: 0; width: 0; height: 0; margin: 0; padding: 0; border: 0; overflow: visible; background: transparent; z-index: 2147483645; pointer-events: none; font-family: "Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
.pill { position: fixed; right: 16px; bottom: 16px; pointer-events: auto; display: flex; align-items: center; gap: 7px; padding: 7px 13px; border-radius: 4px; background: #0e1014; color: #f2ece0; border: 1px solid #6f6a61; box-shadow: 0 10px 28px rgba(0,0,0,0.58); font: 600 12.5px/1.3 "Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; cursor: pointer; }
.pill:hover { border-color: #f2ece0; background: #171b24; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #43b581; flex: 0 0 auto; }
.dot.busy { background: #e29472; }
.dot.relay { background: #56b6c2; }
.pill-sub { font-weight: 500; color: #b8b0a0; font-size: 11.5px; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drawer { position: fixed; right: 16px; bottom: 16px; width: min(500px, calc(100vw - 24px)); max-height: min(84vh, 740px); pointer-events: auto; display: flex; flex-direction: column; border-radius: 4px; background: #0e1014; color: #f2ece0; border: 1px solid #6f6a61; box-shadow: 0 18px 48px rgba(0,0,0,0.75); font: 500 13px/1.4 "Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; overflow: hidden; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; background: #161920; border-bottom: 1px solid #30343e; }
.title { font-weight: 700; font-size: 14px; color: #f2ece0; }
.sub { font-size: 11.5px; color: #b8b0a0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 260px; }
.head-acts { display: flex; gap: 6px; flex-wrap: nowrap; }
.tabs { display: flex; border-bottom: 1px solid #30343e; background: #12151b; }
.tab { all: unset; flex: 1; text-align: center; padding: 8px 6px; font-weight: 600; font-size: 11.5px; color: #b8b0a0; cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; }
.tab:hover { color: #f2ece0; }
.tab.on { color: #f2ece0; border-bottom-color: #f2ece0; background: #191d26; }
.body { padding: 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
label.chk { display: inline-flex; align-items: center; gap: 6px; padding: 5px 8px; border: 1px solid #2f333d; border-radius: 3px; background: #14171e; color: #ece5d6; font-size: 12px; cursor: pointer; user-select: none; }
label.chk input { margin: 0; accent-color: #ece5d6; cursor: pointer; }
button.btn { font: 600 12px/1.3 inherit; padding: 6px 10px; border-radius: 3px; border: 1px solid #595e6a; background: #1a1e27; color: #f2ece0; cursor: pointer; white-space: nowrap; text-align: center; }
button.btn:hover:not(:disabled) { border-color: #f2ece0; background: #232834; }
button.btn:disabled { opacity: 0.45; cursor: not-allowed; }
button.btn.primary { background: #ece5d6; color: #0e1014; border-color: #ece5d6; font-weight: 700; }
button.btn.primary:hover:not(:disabled) { background: #ffffff; }
button.btn.danger { border-color: #c2593a; color: #f2b49d; }
button.icon-btn { font: 600 11.5px/1 inherit; padding: 4px 7px; border-radius: 3px; border: 1px solid #484c57; background: transparent; color: #c7bfb0; cursor: pointer; }
button.icon-btn:hover { color: #f2ece0; border-color: #f2ece0; }
.box { padding: 8px 10px; border-radius: 3px; background: #14171e; border: 1px solid #2f333d; font-size: 12px; display: flex; flex-direction: column; gap: 4px; }
.box-title { font-weight: 700; color: #f2ece0; font-size: 12.5px; }
.meta { font-family: ui-monospace, Consolas, monospace; font-size: 11px; color: #b8b0a0; word-break: break-word; }
.progress { height: 5px; border-radius: 2px; background: #262a34; overflow: hidden; margin-top: 4px; }
.progress-fill { height: 100%; background: #ece5d6; width: 0%; transition: width 0.2s linear; }
.list { max-height: 220px; overflow-y: auto; border: 1px solid #2f333d; border-radius: 3px; background: #12151b; display: flex; flex-direction: column; }
.list-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 9px; border-bottom: 1px solid #222630; font-size: 12px; }
.list-item:last-child { border-bottom: 0; }
.list-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #f2ece0; flex: 1; min-width: 0; }
.tag { font-family: ui-monospace, Consolas, monospace; font-size: 10px; padding: 1px 5px; border: 1px solid #454a56; border-radius: 2px; color: #b8b0a0; flex: 0 0 auto; }
.tag.ok { border-color: #43b581; color: #8de0b8; }
.tag.warn { border-color: #e29472; color: #f2b49d; }
.empty { padding: 12px; text-align: center; color: #9c9588; font-size: 12px; }
.note { font-size: 11px; color: #9c9588; line-height: 1.35; }
.kv { display: grid; grid-template-columns: 125px 1fr; gap: 4px 8px; font-size: 12px; }
.kv-k { color: #9c9588; }
.kv-v { color: #f2ece0; word-break: break-word; }
`;

  let host = null;
  let root = null;
  let container = null;
  let hiddenBySetting = false;
  let open = false;
  let activeTab = "download"; // "download" | "gather" | "tools" | "relay"
  let busy = false;
  let paused = false;
  let stopped = false;
  let statusLine = "Ready on this page";
  let pct = 0;

  // Download All tab state
  let scanData = null;
  let includeNoise = false;
  let sendToStudy = true;
  let skipDuplicates = true;
  const cats = { image: true, video: true, audio: true, document: true, model3d: true, dataset: true, gif: true };
  let dlCounts = { saved: 0, skipped: 0, failed: 0 };

  // Gather -> Distill tab state
  let gatherData = null;
  let lastPipelineMsg = "";

  // Provenance & Tools tab state
  let auditData = null;
  let caseCount = 0;
  let caseAddedHere = false;

  // Relay tab state
  let relayState = { enabled: false, connected: false, killed: false, wsUrl: "ws://127.0.0.1:19989/ws" };

  const sendBg = (msg) => {
    if (!(globalThis.chrome && chrome.runtime && chrome.runtime.sendMessage)) {
      return Promise.reject(new Error("Extension context unavailable"));
    }
    return chrome.runtime.sendMessage(msg);
  };

  function mountHost() {
    if (hiddenBySetting) {
      if (host && host.isConnected) host.remove();
      return;
    }
    if (host && host.isConnected) return;
    host = document.createElement("daylight-universal-dock");
    host.setAttribute("popover", "manual");
    root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = CSS;
    container = document.createElement("div");
    root.append(style, container);
    (document.body || document.documentElement).append(host);
    raiseHost();
  }

  function raiseHost() {
    if (!host || !host.isConnected) return;
    try { if (typeof host.showPopover === "function" && !host.matches(":popover-open")) host.showPopover(); } catch { /* fallback to fixed z-index */ }
  }

  const makeBtn = (label, cls, fn, disabled = false) => {
    const b = el("button", cls, label);
    b.type = "button";
    b.disabled = !!disabled;
    b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); fn(e); });
    return b;
  };

  async function loadSavedUrls() {
    try {
      if (globalThis.chrome && chrome.storage && chrome.storage.local) {
        const g = await chrome.storage.local.get(SAVED_KEY);
        return new Set(Array.isArray(g[SAVED_KEY]) ? g[SAVED_KEY] : []);
      }
    } catch { /* ignore */ }
    return new Set();
  }

  async function saveKnownUrls(set) {
    try {
      if (globalThis.chrome && chrome.storage && chrome.storage.local) {
        await chrome.storage.local.set({ [SAVED_KEY]: [...set].slice(-20000) });
      }
    } catch { /* ignore */ }
  }

  function filteredMedia() {
    const items = (scanData && Array.isArray(scanData.items)) ? scanData.items : [];
    return items.filter((it) => {
      if (!includeNoise && it.noise) return false;
      const c = it.category || "image";
      return cats[c] !== false;
    });
  }

  async function runScan(scrollSteps = 0) {
    busy = true;
    statusLine = scrollSteps > 0 ? `Auto-scrolling and deep scanning (${scrollSteps} steps)...` : "Scanning page media, shadow roots, and metadata...";
    render();
    try {
      const res = await sendBg({ type: "pb-universal-scan", scrollSteps });
      if (res && res.ok && res.scan) {
        scanData = res.scan;
        const kept = filteredMedia().length;
        statusLine = `Found ${kept} items (${scanData.items.length} total, ${scanData.noiseCount || 0} filtered UI/trackers)`;
      } else {
        statusLine = `Scan notice: ${(res && res.error) || "could not scan this page"}`;
      }
    } catch (e) {
      statusLine = `Scan failed: ${e.message}`;
    } finally {
      busy = false;
      render();
    }
    return scanData;
  }

  async function downloadSelectedMedia() {
    if (busy) return;
    if (!scanData) await runScan(0);
    const items = filteredMedia().filter((it) => it.url && /^https?:/i.test(it.url));
    if (!items.length) {
      statusLine = "No downloadable direct media URLs match the current filters.";
      render();
      return;
    }
    busy = true;
    paused = false;
    stopped = false;
    dlCounts = { saved: 0, skipped: 0, failed: 0 };
    pct = 0;
    const known = skipDuplicates ? await loadSavedUrls() : new Set();
    const manifestLines = [];
    const folderSlug = `web-${hostName.replace(/[^a-z0-9]+/g, "-").slice(0, 40)}-${Date.now().toString(36)}`;

    for (let i = 0; i < items.length; i++) {
      if (stopped) break;
      while (paused && !stopped) await new Promise((r) => setTimeout(r, 300));
      if (stopped) break;
      const it = items[i];
      if (skipDuplicates && known.has(it.url)) {
        dlCounts.skipped++;
        pct = Math.round(((i + 1) / items.length) * 100);
        statusLine = `Downloading ${i + 1}/${items.length} (${dlCounts.saved} saved, ${dlCounts.skipped} skipped)`;
        render();
        continue;
      }
      const baseName = (() => {
        try {
          const seg = decodeURIComponent(new URL(it.url).pathname.split("/").pop() || "");
          return seg.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || `item-${i + 1}`;
        } catch { return `item-${i + 1}`; }
      })();
      const filename = `${String(i + 1).padStart(4, "0")}-${baseName}`;
      try {
        const res = await sendBg({
          type: "pb-qs-download",
          url: it.url,
          filename,
          site: hostName || "web",
          fixExt: !/\.[a-z0-9]{2,5}$/i.test(filename),
          study: sendToStudy,
          library: folderSlug,
          noSaveAs: true,
        });
        if (res && !res.error) {
          dlCounts.saved++;
          known.add(it.url);
          manifestLines.push(JSON.stringify({
            schema: "cmmns-universal-media/1",
            page: location.href,
            title: document.title || "",
            category: it.category || "image",
            source: it.source || "dom",
            url: it.url,
            filename: res.filename || filename,
            width: it.width || null,
            height: it.height || null,
            captured_utc: new Date().toISOString(),
          }));
        } else {
          dlCounts.failed++;
        }
      } catch {
        dlCounts.failed++;
      }
      pct = Math.round(((i + 1) / items.length) * 100);
      statusLine = `Downloading ${i + 1}/${items.length} (${dlCounts.saved} saved, ${dlCounts.skipped} skipped, ${dlCounts.failed} failed)`;
      render();
    }

    if (manifestLines.length) {
      const bytes = Array.from(new TextEncoder().encode(manifestLines.join("\n") + "\n"));
      await sendBg({
        type: "pb-qs-bytes",
        bytes,
        mime: "application/x-ndjson",
        filename: `manifest-${Date.now()}.jsonl`,
        site: hostName || "web",
        study: sendToStudy,
        library: folderSlug,
        noSaveAs: true,
      }).catch(() => {});
    }
    if (skipDuplicates) await saveKnownUrls(known);
    busy = false;
    statusLine = stopped
      ? `Stopped (${dlCounts.saved} saved, ${dlCounts.skipped} skipped, ${dlCounts.failed} failed)`
      : `Finished (${dlCounts.saved} saved, ${dlCounts.skipped} skipped, ${dlCounts.failed} failed)`;
    render();
    return { ...dlCounts, total: items.length };
  }

  async function inspectGather() {
    busy = true;
    statusLine = "Inspecting page structure, citations, equations, claims, feeds, and data islands...";
    render();
    try {
      const res = await sendBg({ type: "pb-universal-gather-inspect" });
      if (res && res.ok && res.summary) {
        gatherData = res.summary;
        statusLine = `Decomposed ${gatherData.words} words, ${gatherData.citations.length} citations, ${gatherData.equations.length} equations, ${gatherData.claims.length} claims`;
      } else {
        statusLine = `Gather inspect notice: ${(res && res.error) || "could not inspect page"}`;
      }
    } catch (e) {
      statusLine = `Gather inspect failed: ${e.message}`;
    } finally {
      busy = false;
      render();
    }
    return gatherData;
  }

  async function runGatherAction(action) {
    busy = true;
    statusLine = `Running ${action} on this page...`;
    render();
    try {
      const res = await sendBg({ type: "pb-universal-gather-save", action, study: sendToStudy });
      if (res && res.ok) {
        lastPipelineMsg = res.message || `Completed ${action}`;
        statusLine = lastPipelineMsg;
      } else {
        lastPipelineMsg = `Notice: ${(res && res.error) || "action did not complete"}`;
        statusLine = lastPipelineMsg;
      }
    } catch (e) {
      lastPipelineMsg = `Failed: ${e.message}`;
      statusLine = lastPipelineMsg;
    } finally {
      busy = false;
      render();
    }
  }

  async function runProvenanceAudit() {
    busy = true;
    statusLine = "Running local ownership, rhetoric, persuasion, machine-writing, and fact-check claim audit...";
    render();
    try {
      const res = await sendBg({ type: "pb-universal-audit" });
      if (res && res.ok && res.audit) {
        auditData = res.audit;
        const hits = (auditData.claims || []).length;
        statusLine = `Audit done: ${auditData.site && auditData.site.owner ? auditData.site.owner.name || auditData.site.owner.owner || "owner mapped" : "unlisted domain"}, ${hits} local claim match${hits === 1 ? "" : "es"}`;
      } else {
        statusLine = `Audit notice: ${(res && res.error) || "could not audit page"}`;
      }
    } catch (e) {
      statusLine = `Audit failed: ${e.message}`;
    } finally {
      busy = false;
      render();
    }
    return auditData;
  }

  async function syncCaseCount() {
    try {
      const res = await sendBg({ type: "pb-universal-case-list" });
      if (res && Array.isArray(res.list)) {
        caseCount = res.list.length;
        caseAddedHere = res.list.some((r) => r && r.url === location.href);
        if (open && activeTab === "tools") render();
      }
    } catch { /* ignore */ }
  }

  async function syncRelayStatus() {
    try {
      const st = await sendBg({ type: "pb-workstation-relay-status" });
      if (st && typeof st === "object") {
        relayState = st;
        render();
      }
    } catch { /* ignore */ }
  }

  async function toggleRelay() {
    const enable = !relayState.enabled;
    const st = await sendBg({ type: "pb-workstation-relay-toggle", enable, userApproved: true }).catch(() => null);
    if (st && typeof st === "object") relayState = { ...relayState, ...st };
    statusLine = enable ? "Local MCP Relay enabled (127.0.0.1:19989) across all open non-sensitive pages." : "Local MCP Relay disconnected.";
    render();
    setTimeout(syncRelayStatus, 700);
  }

  async function killRelay() {
    const st = await sendBg({ type: "pb-workstation-relay-kill" }).catch(() => null);
    if (st && typeof st === "object") relayState = { ...relayState, ...st, enabled: false, connected: false, killed: true };
    statusLine = "Local MCP Relay killed for this browser session.";
    render();
  }

  function renderDownloadTab(body) {
    const items = filteredMedia();
    const box = el("div", "box");
    box.append(
      el("div", "box-title", statusLine),
      el("div", "meta", scanData
        ? `Showing ${items.length} of ${scanData.items.length} scanned | Saved ${dlCounts.saved} | Skipped ${dlCounts.skipped} | Failed ${dlCounts.failed}`
        : "Click Scan Page or Auto-Scroll to inspect every image, video, audio, PDF, 3D model, and dataset on this page.")
    );
    if (busy && pct > 0) {
      const p = el("div", "progress");
      const pf = el("div", "progress-fill");
      pf.style.width = `${Math.max(4, Math.min(100, pct))}%`;
      p.append(pf);
      box.append(p);
    }
    body.append(box);

    const grid = el("div", "grid3");
    const catLabels = [
      ["image", "Images"], ["video", "Video"], ["audio", "Audio"],
      ["document", "Papers/PDF"], ["model3d", "3D/HDRI"], ["dataset", "Datasets"], ["gif", "GIFs"],
    ];
    for (const [key, lbl] of catLabels) {
      const l = el("label", "chk");
      const cb = el("input");
      cb.type = "checkbox";
      cb.checked = !!cats[key];
      cb.disabled = busy;
      cb.addEventListener("change", () => { cats[key] = cb.checked; render(); });
      const n = (scanData && scanData.countsByCategory && scanData.countsByCategory[key]) || 0;
      l.append(cb, el("span", null, scanData ? `${lbl} (${n})` : lbl));
      grid.append(l);
    }
    body.append(grid);

    const optsRow = el("div", "row");
    for (const [labelText, getter, setter] of [
      ["Route to Study", () => sendToStudy, (v) => { sendToStudy = v; }],
      ["Skip duplicates", () => skipDuplicates, (v) => { skipDuplicates = v; }],
      ["Include small/UI icons", () => includeNoise, (v) => { includeNoise = v; }],
    ]) {
      const l = el("label", "chk");
      const cb = el("input");
      cb.type = "checkbox";
      cb.checked = getter();
      cb.disabled = busy;
      cb.addEventListener("change", () => { setter(cb.checked); render(); });
      l.append(cb, el("span", null, labelText));
      optsRow.append(l);
    }
    body.append(optsRow);

    const acts = el("div", "row");
    if (busy) {
      acts.append(
        makeBtn(paused ? "Resume" : "Pause", "btn", () => { paused = !paused; render(); }),
        makeBtn("Stop", "btn danger", () => { stopped = true; render(); })
      );
    } else {
      acts.append(
        makeBtn("Scan Page", "btn", () => { runScan(0); }),
        makeBtn("Auto-Scroll & Deep Re-Scan", "btn", () => { runScan(10); }),
        makeBtn(scanData ? `Download All (${items.length})` : "Scan & Download All", "btn primary", () => { downloadSelectedMedia(); }),
        makeBtn("Open Visual Workbench", "btn", () => { sendBg({ type: "pb-universal-open-workbench" }).catch(() => {}); })
      );
    }
    body.append(acts);

    if (globalThis.PBLikesUi || globalThis.PBLibraryUi) {
      const sRow = el("div", "row");
      if (globalThis.PBLikesUi) sRow.append(makeBtn("Focus X Likes / Bookmarks Bar", "btn", () => { window.scrollTo(0, 0); }));
      if (globalThis.PBLibraryUi) sRow.append(makeBtn("Focus Page Library Bar", "btn", () => { window.scrollTo(0, 0); }));
      body.append(sRow);
    }

    const list = el("div", "list");
    if (!scanData) {
      list.append(el("div", "empty", "No scan run yet. Click Scan Page to inspect all modalities on this website."));
    } else if (!items.length) {
      list.append(el("div", "empty", "Zero items match your selected modality filters. Try Auto-Scroll or enable Include small/UI icons."));
    } else {
      for (const it of items.slice(0, 120)) {
        const row = el("div", "list-item");
        const base = (() => { try { return decodeURIComponent(new URL(it.url).pathname.split("/").pop() || it.url.slice(0, 50)); } catch { return String(it.url || "").slice(0, 50); } })();
        row.append(
          el("span", "tag", it.category || "image"),
          el("span", "list-name", base + (it.width && it.height ? ` (${it.width}x${it.height})` : "")),
          makeBtn("Save", "btn", () => {
            sendBg({
              type: "pb-qs-download",
              url: it.url,
              filename: base.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "media",
              site: hostName || "web",
              fixExt: true,
              study: sendToStudy,
              noSaveAs: true,
            }).then(() => { statusLine = `Saved ${base}`; render(); }).catch(() => {});
          }, !it.url || !/^https?:/i.test(it.url))
        );
        list.append(row);
      }
    }
    body.append(list);
  }

  function renderGatherTab(body) {
    const box = el("div", "box");
    box.append(
      el("div", "box-title", "Commons -> Gather -> Distill Intake"),
      el("div", "meta", lastPipelineMsg || statusLine)
    );
    if (gatherData) {
      const kv = el("div", "kv");
      const rows = [
        ["Text block", `${gatherData.words.toLocaleString("en")} words (${gatherData.textFrom})`],
        ["Structure", `${gatherData.headings} headings, ${gatherData.codeBlocks} code blocks, ${gatherData.tables} tables`],
        ["Citations", `${gatherData.citations.length} links/DOIs/arXiv IDs`],
        ["Equations & Claims", `${gatherData.equations.length} equations, ${gatherData.claims.length} quantitative claims`],
        ["Feeds & Islands", `${gatherData.feeds} RSS/Atom feeds, ${gatherData.dataIslands} JSON-LD/data islands`],
        ["Media attached", `${gatherData.mediaCount} items`],
      ];
      for (const [k, v] of rows) {
        kv.append(el("div", "kv-k", k), el("div", "kv-v", v));
      }
      box.append(kv);
    }
    body.append(box);

    const primaryRow = el("div", "row");
    primaryRow.append(
      makeBtn("Inspect Page Structure", "btn", () => { inspectGather(); }, busy),
      makeBtn("Save Full Page + Media + Study Bundle", "btn primary", () => { runGatherAction("study-bundle"); }, busy)
    );
    body.append(primaryRow);

    const captureRow = el("div", "grid2");
    captureRow.append(
      makeBtn("Save as Study Note (.md)", "btn", () => { runGatherAction("note"); }, busy),
      makeBtn("Save as Visual Card (.png)", "btn", () => { runGatherAction("card"); }, busy),
      makeBtn("Capture as Custody Evidence", "btn", () => { runGatherAction("capture"); }, busy),
      makeBtn("Export Manifest (.jsonl)", "btn", () => { runGatherAction("manifest"); }, busy),
      makeBtn("Copy with Citation", "btn", () => { runGatherAction("caption"); }, busy),
      makeBtn("Save Full Page (Text + Files)", "btn", () => { runGatherAction("page"); }, busy)
    );
    body.append(captureRow);

    if (gatherData && (gatherData.citations.length || gatherData.claims.length)) {
      const list = el("div", "list");
      for (const c of gatherData.claims.slice(0, 12)) {
        const li = el("div", "list-item");
        li.append(el("span", "tag", "claim"), el("span", "list-name", c));
        list.append(li);
      }
      for (const u of gatherData.citations.slice(0, 12)) {
        const li = el("div", "list-item");
        li.append(el("span", "tag", "cite"), el("span", "list-name", u));
        list.append(li);
      }
      body.append(list);
    }

    body.append(el("div", "note", "Study bundles emit daylight.sidecar/1 notes, JSON metadata, and harrington-tri-channel/1 study digests ready for Gather and native BuildLang Distill pipelines."));
  }

  function renderToolsTab(body) {
    const auditRow = el("div", "row");
    auditRow.append(
      makeBtn("Run Provenance, Rhetoric & Claims Audit", "btn primary", () => { runProvenanceAudit(); }, busy),
      makeBtn("Open Full Site Card Overlay", "btn", () => {
        sendBg({ type: "pb-site-page" }).then(() => { statusLine = "Opened full Site Card overlay."; render(); }).catch(() => {});
      }),
      makeBtn(caseAddedHere ? `In Case (${caseCount})` : `Add to Case (${caseCount})`, "btn", () => {
        sendBg({ type: "pb-universal-case-add" }).then((r) => {
          if (r && Array.isArray(r.list)) { caseCount = r.list.length; caseAddedHere = true; statusLine = `Added page to investigation case (${caseCount} total).`; render(); }
        }).catch(() => {});
      }, caseAddedHere)
    );
    body.append(auditRow);

    if (auditData) {
      const box = el("div", "box");
      box.append(el("div", "box-title", `Local Audit: ${auditData.domain || hostName}`));
      const kv = el("div", "kv");
      const owner = auditData.site && auditData.site.owner;
      const stateLinks = (auditData.site && auditData.site.state) || [];
      const text = auditData.text || {};
      const rows = [
        ["Owner", owner ? `${owner.owner || owner.name || "Listed"}${owner.type ? ` (${owner.type})` : ""}${owner.country ? `, ${owner.country}` : ""}` : "Not in bundled ownership table"],
        ["State links", stateLinks.length ? stateLinks.map((x) => x.state || x.outlet || x.type).join(", ") : "None listed"],
        ["Article text", text.article ? `${text.article.chars.toLocaleString("en")} chars` : "No article block detected"],
        ["Rhetoric markers", text.article && text.article.markers && text.article.markers.length ? text.article.markers.join(", ") : "None flagged"],
        ["Persuasion cues", text.article && text.article.techniques && text.article.techniques.length ? text.article.techniques.join(", ") : "None flagged"],
        ["Machine signs", text.article ? (text.article.leak ? "Leaked AI boilerplate" : text.article.machineLike ? "Machine-like patterns" : "None flagged") : "N/A"],
        ["Fact-check matches", `${(auditData.claims || []).length} local match${(auditData.claims || []).length === 1 ? "" : "es"} (offline 6 MB index)`],
      ];
      for (const [k, v] of rows) kv.append(el("div", "kv-k", k), el("div", "kv-v", v));
      box.append(kv);
      body.append(box);

      if (auditData.claims && auditData.claims.length) {
        const list = el("div", "list");
        for (const h of auditData.claims.slice(0, 15)) {
          const li = el("div", "list-item");
          li.append(el("span", "tag warn", h.rating || "claim"), el("span", "list-name", h.claim || h.text || h.publisher || "Matched claim"));
          list.append(li);
        }
        body.append(list);
      }
    }

    const wbBox = el("div", "box");
    wbBox.append(el("div", "box-title", "The Commons Full Workbench Suite"));
    const wbGrid = el("div", "grid3");
    const pages = [
      ["sidepanel", "Side Panel"],
      ["save.html", "Save Workbench"],
      ["analyze.html", "Analyse & C2PA"],
      ["convert.html", "Convert & Clean"],
      ["collections.html", "Collections"],
      ["boards.html", "Study Boards"],
      ["sheets.html", "Proof Sheets"],
      ["dashboard.html", "Feed Dashboard"],
      ["history.html", "History & Trails"],
      ["sites.html", "Site Directory"],
      ["protection.html", "Source Protection"],
      ["selfaudit.html", "Self-Audit"],
      ["learn.html", "Learn & Guide"],
      ["transparency.html", "Transparency"],
      ["options.html", "Options"],
    ];
    for (const [page, lbl] of pages) {
      wbGrid.append(makeBtn(lbl, "btn", () => {
        if (page === "save.html") sendBg({ type: "pb-universal-open-workbench" }).catch(() => {});
        else sendBg({ type: "pb-open-ext-page", page }).catch(() => {});
      }));
    }
    wbBox.append(wbGrid);
    body.append(wbBox);
  }

  function renderRelayTab(body) {
    const box = el("div", "box");
    const stateTag = relayState.killed
      ? "KILLED (reload extension to reset)"
      : relayState.connected
        ? "CONNECTED (live loopback WebSocket)"
        : relayState.enabled
          ? "ENABLED (waiting for local relay server)"
          : "DISABLED (opt-in required)";
    box.append(
      el("div", "box-title", "Local Accountable MCP Relay (127.0.0.1)"),
      el("div", "meta", `Status: ${stateTag}`),
      el("div", "meta", `Endpoint: ${relayState.wsUrl || "ws://127.0.0.1:19989/ws"}`)
    );
    body.append(box);

    const row = el("div", "row");
    row.append(
      makeBtn(relayState.enabled ? "Disconnect Local MCP Relay" : "Connect Local MCP Relay (127.0.0.1)", "btn primary", () => { toggleRelay(); }, !!relayState.killed),
      makeBtn("Refresh Status", "btn", () => { syncRelayStatus(); }),
      makeBtn("Kill Switch", "btn danger", () => { killRelay(); }, !!relayState.killed)
    );
    body.append(row);

    const caps = el("div", "box");
    caps.append(
      el("div", "box-title", "Allowed All-Site & Pipeline Actions"),
      el("div", "note", "When enabled, local Antigravity MCP tools can invoke web_scan_media, web_download_all_media, web_capture_study, web_gather_distill, web_provenance_audit, and Discord archival on open non-sensitive tabs under your browser session."),
      el("div", "note", "Fail-closed boundaries: login, OAuth, SSO, CAPTCHA, payment, checkout, billing, password fields, and vault origins are refused automatically and handed back to you.")
    );
    body.append(caps);
  }

  function setOpen(nextOpen, tab = null) {
    open = !!nextOpen;
    if (tab && ["download", "gather", "tools", "relay"].includes(tab)) activeTab = tab;
    if (open) {
      syncRelayStatus();
      syncCaseCount();
      if (activeTab === "download" && !scanData && !busy) runScan(0);
      if (activeTab === "gather" && !gatherData && !busy) inspectGather();
    }
    render();
    raiseHost();
  }

  function render() {
    mountHost();
    if (hiddenBySetting || !container) return;
    raiseHost();

    if (!open) {
      const pill = el("button", "pill");
      pill.type = "button";
      pill.setAttribute("aria-label", "Open The Commons Suite on this webpage");
      const dotCls = busy ? "dot busy" : relayState.connected ? "dot relay" : "dot";
      pill.append(
        el("span", dotCls),
        el("span", null, busy ? "CMMNS Working" : "CMMNS Suite"),
        el("span", "pill-sub", hostName || "page")
      );
      pill.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); });
      container.replaceChildren(pill);
      return;
    }

    const drawer = el("section", "drawer");
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "The Commons Universal Suite");

    const head = el("div", "head");
    const hLeft = el("div");
    hLeft.append(
      el("div", "title", "The Commons Suite"),
      el("div", "sub", `${hostName}${document.title ? " - " + document.title.slice(0, 60) : ""}`)
    );
    const hRight = el("div", "head-acts");
    const relayLbl = relayState.connected ? "Relay: On" : relayState.enabled ? "Relay: Wait" : "Relay: Off";
    hRight.append(
      makeBtn(relayLbl, "icon-btn", () => { toggleRelay(); }),
      makeBtn("Hide site", "icon-btn", () => {
        hiddenBySetting = true;
        sendBg({ type: "pb-universal-hide-site", host: hostName }).catch(() => {});
        if (host && host.isConnected) host.remove();
      }),
      makeBtn("Minimize", "icon-btn", () => setOpen(false))
    );
    head.append(hLeft, hRight);

    const tabs = el("div", "tabs");
    const tabSpecs = [
      ["download", `Download All${scanData ? ` (${filteredMedia().length})` : ""}`],
      ["gather", "Gather -> Distill"],
      ["tools", "Provenance & Tools"],
      ["relay", "MCP Relay"],
    ];
    for (const [id, lbl] of tabSpecs) {
      const t = el("button", "tab" + (activeTab === id ? " on" : ""), lbl);
      t.type = "button";
      t.addEventListener("click", () => {
        activeTab = id;
        if (id === "download" && !scanData && !busy) runScan(0);
        if (id === "gather" && !gatherData && !busy) inspectGather();
        if (id === "tools") syncCaseCount();
        if (id === "relay") syncRelayStatus();
        render();
      });
      tabs.append(t);
    }

    const body = el("div", "body");
    if (activeTab === "download") renderDownloadTab(body);
    else if (activeTab === "gather") renderGatherTab(body);
    else if (activeTab === "tools") renderToolsTab(body);
    else renderRelayTab(body);

    drawer.append(head, tabs, body);
    container.replaceChildren(drawer);
  }

  async function initSettings() {
    try {
      if (globalThis.chrome && chrome.storage && chrome.storage.local) {
        const g = await chrome.storage.local.get("pb.settings");
        const s = (g && g["pb.settings"]) || {};
        if (s.universalDock === false) hiddenBySetting = true;
        if (Array.isArray(s.universalDockOffSites) && s.universalDockOffSites.includes(hostName)) hiddenBySetting = true;
      }
    } catch { /* default visible */ }
    if (!hiddenBySetting) {
      render();
      syncRelayStatus();
    }
  }

  if (globalThis.chrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg) return false;
      if (msg.type === "pb-universal-toggle") {
        hiddenBySetting = false;
        setOpen(msg.open !== undefined ? !!msg.open : !open, msg.tab || null);
        sendResponse({ ok: true, open, activeTab });
        return false;
      }
      if (msg.type === "pb-universal-status") {
        sendResponse({
          ok: true,
          open,
          activeTab,
          busy,
          host: hostName,
          url: location.href,
          title: document.title || "",
          mediaCount: scanData ? filteredMedia().length : 0,
        });
        return false;
      }
      return false;
    });
  }

  initSettings();

  return Object.freeze({
    render,
    setOpen,
    runScan,
    downloadSelectedMedia,
    inspectGather,
    runGatherAction,
    runProvenanceAudit,
    getState: () => ({ open, activeTab, busy, host: hostName, scanData, gatherData, auditData, relayState }),
  });
})();
