// Toolbar popup: Download All & Study hub, what CMMNS sees on the current page, the main actions,
// pause and settings.
(async () => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  await PBSettings.ready;
  for (const k of ["paused", "feeds", "auto"]) {
    $(k).checked = PBSettings.get()[k];
    $(k).addEventListener("change", () => PBSettings.save({ [k]: $(k).checked }).catch((e) => console.error("[cmmns] could not save settings", e)));
  }
  // How old the catalogue is: always shown, calm wording, never an alarm (src/ext/freshness.js).
  PBFreshness.ready.then((v) => { if (v) $("freshness").textContent = `Catalogue: ${v.label}. ${v.line}`; });
  $("options").addEventListener("click", () => { chrome.runtime.openOptionsPage(); window.close(); });
  // The side panel (sidepanel.html): Chrome's side panel, Firefox's sidebar. Opened on this click.
  $("side").hidden = !(chrome.sidePanel || (globalThis.browser && browser.sidebarAction));
  // The window id is read first: the open call itself must run straight from the click.
  let windowId = null;
  if (chrome.sidePanel) chrome.windows.getCurrent().then((w) => { windowId = w.id; }, () => {});
  $("side").addEventListener("click", () => {
    const open = chrome.sidePanel ? chrome.sidePanel.open({ windowId }) : browser.sidebarAction.open();
    open.then(() => window.close(), (e) => console.error("[cmmns] could not open the side panel", e));
  });

  $("dashboard").addEventListener("click", () => { chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") }); window.close(); });
  document.getElementById("history").addEventListener("click", () => { chrome.tabs.create({ url: chrome.runtime.getURL("history.html") }); window.close(); });
  document.getElementById("analyze").addEventListener("click", () => { chrome.tabs.create({ url: chrome.runtime.getURL("analyze.html") }); window.close(); });
  document.getElementById("transparency").addEventListener("click", () => { chrome.tabs.create({ url: chrome.runtime.getURL("transparency.html") }); window.close(); });

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabUrl = (tab && tab.url) || "";
  const isHttp = /^https?:\/\//i.test(tabUrl);
  let host = "";
  try { host = isHttp ? new URL(tabUrl).hostname.replace(/^www\./, "") : ""; } catch { host = ""; }
  const isDiscord = /(^|\.)discord\.com$/i.test(host);
  const isX = /^(x|twitter|mobile\.x|mobile\.twitter)\.com$/i.test(host);
  const isReddit = /(^|\.)reddit\.com$/i.test(host);
  const onXCol = isX && PB.xCollectionRoute && !!PB.xCollectionRoute(tabUrl);
  const onLib = (isX || isReddit) && PB.libraryOf && !!PB.libraryOf(tabUrl);

  // Source protection (protection.html) and "What CMMNS shows about you" (selfaudit.html).
  const protectedMode = PBSettings.get().protection;
  $("protection-on").hidden = !protectedMode;
  $("protect").addEventListener("click", () => { chrome.tabs.create({ url: chrome.runtime.getURL("protection.html") }); window.close(); });
  $("selfaudit").addEventListener("click", () => { chrome.tabs.create({ url: chrome.runtime.getURL(`selfaudit.html${tab && tab.id != null ? `?tab=${tab.id}` : ""}`) }); window.close(); });

  // Context-aware Download All Hub at the top of the popup.
  if (isDiscord && tab && tab.id != null) {
    $("site").textContent = "Discord";
    $("discord-hub").hidden = false;
    $("media-save").classList.remove("primary");
    $("sentence").textContent = "Download the active Discord channel, scan and download an entire server, or inspect every attachment on screen.";
    const openDiscord = (subTab) => {
      chrome.runtime.sendMessage({ type: "pb-discord-open", tabId: tab.id, tab: subTab })
        .then(() => window.close())
        .catch((e) => console.error("[cmmns] could not open Discord archiver", e));
    };
    $("discord-open-channel").addEventListener("click", () => openDiscord("channel"));
    $("discord-open-server").addEventListener("click", () => openDiscord("server"));
    const relayBtn = $("discord-relay-toggle");
    const drawRelay = (st) => {
      const on = !!(st && st.enabled);
      relayBtn.textContent = on ? (st.connected ? "Local MCP Relay Connected (Click to Disconnect)" : "Local MCP Relay On - Waiting for Server") : "Connect Local MCP Relay (127.0.0.1)";
    };
    chrome.runtime.sendMessage({ type: "pb-workstation-relay-status" }).then(drawRelay).catch(() => {});
    relayBtn.addEventListener("click", async () => {
      const cur = await chrome.runtime.sendMessage({ type: "pb-workstation-relay-status" }).catch(() => ({ enabled: false }));
      const next = await chrome.runtime.sendMessage({ type: "pb-workstation-relay-toggle", enable: !(cur && cur.enabled), userApproved: true }).catch(() => null);
      drawRelay(next);
    });
  } else if ((isX || isReddit) && tab && tab.id != null) {
    $("social-bulk-hub").hidden = false;
    if (isX) $("x-shortcuts").hidden = false;
    const wakeBtn = $("social-wake-bar");
    if (onXCol) {
      wakeBtn.textContent = "Open X Likes / Bookmarks Download All Bar";
      $("media-save").classList.remove("primary");
    } else if (onLib) {
      wakeBtn.textContent = "Open Page Library Download All Bar";
      $("media-save").classList.remove("primary");
    } else {
      wakeBtn.hidden = true;
    }
    wakeBtn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "pb-wake-tab", tabId: tab.id }).catch(() => {});
      await chrome.tabs.sendMessage(tab.id, { type: onXCol ? "pb-likes-focus" : "pb-library-focus" }).catch(() => {});
      window.close();
    });
    $("open-x-likes").addEventListener("click", () => { chrome.tabs.create({ url: "https://x.com/i/history/likes" }); window.close(); });
    $("open-x-bookmarks").addEventListener("click", () => { chrome.tabs.create({ url: "https://x.com/i/bookmarks" }); window.close(); });
  }

  // Universal In-Page CMMNS Suite, Download All, Study, and Local MCP Relay controls (any webpage).
  const dockBtn = $("open-universal-dock");
  dockBtn.disabled = !isHttp;
  if (isDiscord) dockBtn.hidden = true;
  dockBtn.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "pb-universal-dock-open", tabId: tab.id, tab: "download" })
      .then(() => window.close())
      .catch((e) => console.error("[cmmns] could not open in-page CMMNS suite", e));
  });
  const uniRelayBtn = $("universal-relay-toggle");
  if (isDiscord) uniRelayBtn.hidden = true;
  const drawUniRelay = (st) => {
    const on = !!(st && st.enabled);
    uniRelayBtn.textContent = on ? (st.connected ? "Local MCP Relay Connected (Click to Disconnect)" : "Local MCP Relay On - Waiting for Server") : "Connect Local MCP Relay (127.0.0.1)";
  };
  chrome.runtime.sendMessage({ type: "pb-workstation-relay-status" }).then(drawUniRelay).catch(() => {});
  uniRelayBtn.addEventListener("click", async () => {
    const cur = await chrome.runtime.sendMessage({ type: "pb-workstation-relay-status" }).catch(() => ({ enabled: false }));
    const next = await chrome.runtime.sendMessage({ type: "pb-workstation-relay-toggle", enable: !(cur && cur.enabled), userApproved: true }).catch(() => null);
    drawUniRelay(next);
  });
  $("media-save").disabled = !isHttp;
  $("media-save").addEventListener("click", () => chrome.runtime.sendMessage({ type: "pb-media-scan", tab }).then(() => window.close()).catch((e) => console.error("[cmmns] could not read the page's media", e)));
  $("page-save-study").disabled = !isHttp || protectedMode;
  $("page-save-study").addEventListener("click", () => chrome.runtime.sendMessage({ type: "pb-quick-page-study", tabId: tab.id }).then(() => window.close()).catch((e) => console.error("[cmmns] could not save page to study", e)));

  // Add to case (src/ext/case-inbox.js): this tab's address and title, kept in this browser only.
  const caseCount = (n) => { $("case-save").textContent = n ? `Save case list (${n})` : "Save case list"; $("case-save").disabled = !n; };
  $("case-add").disabled = !PBCaseInbox.row(tab);
  PBCaseInbox.load().then((l) => caseCount(l.length)).catch((e) => console.error("[cmmns] could not read the case list", e));
  $("case-add").addEventListener("click", () => PBCaseInbox.add(tab).then((l) => { caseCount(l.length); $("case-add").textContent = "Added to case"; $("case-add").disabled = true; })
    .catch((e) => console.error("[cmmns] could not add to the case list", e)));
  for (const page of ["collections", "convert"]) $(page).addEventListener("click", () => { chrome.tabs.create({ url: chrome.runtime.getURL(page + ".html") }); window.close(); });
  PBAdblockPopup.wire(tab);
  $("case-save").addEventListener("click", () => PBCaseInbox.load().then((l) => PBCaseInbox.save(l)).catch((e) => console.error("[cmmns] could not save the case list", e)));
  const send = (msg) => (tab && tab.id != null ? chrome.tabs.sendMessage(tab.id, msg).catch(() => null) : Promise.resolve(null));
  // The site card for the page being read: injected into this tab only, only on this click.
  const web = isHttp || (tab && !tab.url);
  $("sitecard").disabled = !web;
  $("sitecard").addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "pb-site-page", tabId: tab.id }).then((r) => { if (r && r.error) console.error("[cmmns] site card failed", r.error); window.close(); })
      .catch((e) => console.error("[cmmns] site card failed", e));
  });
  // Adapter health on demand (src/ext/health.js): counts what CMMNS' reader finds here now.
  $("selftest-run").disabled = !web;
  $("selftest-run").addEventListener("click", async () => {
    const box = $("selftest");
    box.replaceChildren();
    for (const [k, v] of PB.selfTestLines(await send({ type: "pb-selftest" }))) {
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v;
      box.append(dt, dd);
    }
    box.hidden = false;
  });
  const s = await send({ type: "pb-summary" });
  const buttons = ["scan", "panel", "export"];
  if (!s) { buttons.forEach((b) => ($(b).disabled = true)); await PBServer.offer(tab); return; }

  $("site").textContent = s.site + (s.feed ? " feed" : " thread");
  $("sentence").textContent = s.sentence || (s.feed ? "Rest the pointer on any post to see what CMMNS knows about it." : "Reading the thread...");
  const facts = [
    ["Posts on screen", s.posts],
    ["Accounts read", `${s.lookedUp} of ${s.lookedUp + s.pending}`],
    ["Flagged accounts", s.flagged, s.flagged > 0],
    ["Coordination signs", s.signs, s.signs > 0],
    ["Top origins", (s.origins || []).slice(0, 3).map((o) => `${o.place} ${o.n}`).join(", ") || "none read yet"],
    s.scanning ? ["Reading now", `${s.scanning} left`] : null,
  ].filter((f) => f && f[1] != null);
  for (const [k, v, hot] of facts) {
    const dt = document.createElement("dt"); dt.textContent = k;
    const dd = document.createElement("dd"); dd.textContent = String(v); if (hot) dd.className = "hot";
    $("facts").append(dt, dd);
  }
  $("scan").disabled = !s.pending || !!s.scanning || protectedMode;
  $("scan").textContent = s.pending ? `Read ${Math.min(s.pending, 200)} more accounts` : "All accounts read";
  $("panel").disabled = !!s.feed;
  $("export").disabled = !!s.feed;
  $("scan").addEventListener("click", () => { send({ type: "pb-scan" }); window.close(); });
  $("panel").addEventListener("click", () => { send({ type: "pb-panel" }); window.close(); });
  $("export").addEventListener("click", () => { send({ type: "pb-export" }); window.close(); });
})().catch((e) => console.error("[cmmns] popup failed", e));
