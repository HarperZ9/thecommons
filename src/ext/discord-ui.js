// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// In-app Discord CMMNS UI & full Server, Channel, Thread, DM, and Media Archiver.
// Mounts as a top-layer manual popover with closed Shadow DOM so Discord's layout,
// overflow clipping, modals, and theme styles never hide it, plus injects a quick
// "Download All" trigger button into Discord's channel header toolbar.
// Supports active-channel full-history capture, entire-server multi-channel scanning
// and sequential download, instant media inspection, deduplication, and Study pipeline
// exports (daylight.sidecar/1 + cmmns-discord-channel-digest/1 + harrington-tri-channel/1).
globalThis.PBDiscordUi = (() => {
  "use strict";
  if (!globalThis.PBQuickSites || !PBQuickSites.isDiscord) return null;

  // Remove any stale pre-update Discord UI hosts or bars left by an invalidated extension context.
  for (const old of document.querySelectorAll("daylight-discord-ui, .pb-discord, [data-cmmns-discord-btn]")) old.remove();

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const slug = (s) => String(s || "channel").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "channel";
  const SAVED_KEY = "pb.discord.saved.v1";

  const CSS = `
:host { all: initial; position: fixed !important; inset: auto !important; left: 0; top: 0; width: 0; height: 0; margin: 0; padding: 0; border: 0; overflow: visible; background: transparent; z-index: 2147483645; pointer-events: none; font-family: "Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
.dock { position: fixed; right: 18px; bottom: 18px; pointer-events: auto; display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 4px; background: #0e1014; color: #f2ece0; border: 1px solid #6f6a61; box-shadow: 0 10px 28px rgba(0,0,0,0.6); font: 600 13px/1.3 "Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; cursor: pointer; }
.dock:hover { border-color: #f2ece0; background: #171a21; }
.dock-dot { width: 8px; height: 8px; border-radius: 50%; background: #43b581; flex: 0 0 auto; }
.dock-dot.busy { background: #e29472; }
.dock-sub { font-weight: 500; color: #b8b0a0; font-size: 12px; }
.drawer { position: fixed; right: 18px; bottom: 18px; width: min(460px, calc(100vw - 24px)); max-height: min(82vh, 720px); pointer-events: auto; display: flex; flex-direction: column; border-radius: 4px; background: #0e1014; color: #f2ece0; border: 1px solid #6f6a61; box-shadow: 0 16px 44px rgba(0,0,0,0.72); font: 500 13px/1.4 "Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; overflow: hidden; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; background: #161920; border-bottom: 1px solid #30343e; }
.title { font-weight: 700; font-size: 14px; color: #f2ece0; }
.sub { font-size: 12px; color: #b8b0a0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 290px; }
.head-acts { display: flex; gap: 6px; }
.tabs { display: flex; border-bottom: 1px solid #30343e; background: #12151b; }
.tab { all: unset; flex: 1; text-align: center; padding: 8px 10px; font-weight: 600; font-size: 12px; color: #b8b0a0; cursor: pointer; border-bottom: 2px solid transparent; }
.tab:hover { color: #f2ece0; }
.tab.on { color: #f2ece0; border-bottom-color: #f2ece0; background: #191d26; }
.body { padding: 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.grid-checks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
label.chk { display: inline-flex; align-items: center; gap: 6px; padding: 5px 8px; border: 1px solid #2f333d; border-radius: 3px; background: #14171e; color: #ece5d6; font-size: 12px; cursor: pointer; user-select: none; }
label.chk input { margin: 0; accent-color: #ece5d6; cursor: pointer; }
.field { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: #c7bfb0; }
select, input[type="text"], input[type="search"] { font: 500 12px/1.3 inherit; padding: 5px 8px; border-radius: 3px; border: 1px solid #484c57; background: #171a21; color: #f2ece0; }
input[type="search"] { flex: 1; min-width: 120px; }
button.btn { font: 600 12px/1.3 inherit; padding: 6px 11px; border-radius: 3px; border: 1px solid #595e6a; background: #1a1e27; color: #f2ece0; cursor: pointer; white-space: nowrap; }
button.btn:hover:not(:disabled) { border-color: #f2ece0; background: #232834; }
button.btn:disabled { opacity: 0.45; cursor: not-allowed; }
button.btn.primary { background: #ece5d6; color: #0e1014; border-color: #ece5d6; font-weight: 700; }
button.btn.primary:hover:not(:disabled) { background: #ffffff; }
button.btn.danger { border-color: #c2593a; color: #f2b49d; }
button.icon-btn { font: 600 12px/1 inherit; padding: 4px 8px; border-radius: 3px; border: 1px solid #484c57; background: transparent; color: #c7bfb0; cursor: pointer; }
button.icon-btn:hover { color: #f2ece0; border-color: #f2ece0; }
.status-box { padding: 8px 10px; border-radius: 3px; background: #14171e; border: 1px solid #2f333d; font-size: 12px; }
.status-line { font-weight: 600; color: #f2ece0; margin-bottom: 4px; }
.status-meta { font-family: ui-monospace, Consolas, monospace; font-size: 11px; color: #b8b0a0; }
.progress { height: 5px; border-radius: 2px; background: #262a34; overflow: hidden; margin-top: 6px; }
.progress-fill { height: 100%; background: #ece5d6; width: 0%; transition: width 0.2s linear; }
.list { max-height: 230px; overflow-y: auto; border: 1px solid #2f333d; border-radius: 3px; background: #12151b; display: flex; flex-direction: column; }
.list-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 9px; border-bottom: 1px solid #222630; font-size: 12px; }
.list-item:last-child { border-bottom: 0; }
.list-item label { display: flex; align-items: center; gap: 7px; flex: 1; min-width: 0; cursor: pointer; }
.list-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #f2ece0; }
.kind-tag { font-family: ui-monospace, Consolas, monospace; font-size: 10px; padding: 1px 5px; border: 1px solid #454a56; border-radius: 2px; color: #b8b0a0; flex: 0 0 auto; }
.empty { padding: 14px; text-align: center; color: #9c9588; font-size: 12px; }
.foot-note { font-size: 11px; color: #9c9588; line-height: 1.35; }
`;

  let host = null;
  let root = null;
  let container = null;
  let open = false;
  let activeTab = "channel";
  let running = false;
  let runningMode = null; // "channel" | "server"
  let paused = false;
  let stopped = false;
  let skipChannel = false;
  let includeSmall = false;
  let sendToStudy = true;
  let skipDuplicates = true;
  let maxMessages = 0; // 0 = all
  let pace = "reading";
  let serverSearch = "";
  let discoveredChannels = [];
  let selectedChannelIds = new Set();
  let visibleMediaCache = [];
  let relayState = { enabled: false, connected: false, killed: false };
  const cats = { image: true, video: true, audio: true, document: true, model3d: true, dataset: true, text: true };
  let stats = {
    server: "",
    channel: "",
    channelIdx: 0,
    channelTotal: 0,
    messages: 0,
    media: 0,
    saved: 0,
    skipped: 0,
    failed: 0,
    status: "Ready",
    pct: 0,
  };

  const PACES = { careful: [1100, 500], reading: [650, 350], fast: [300, 180] };

  async function loadSavedSet() {
    try {
      if (globalThis.chrome && chrome.storage && chrome.storage.local) {
        const g = await chrome.storage.local.get(SAVED_KEY);
        return new Set(Array.isArray(g[SAVED_KEY]) ? g[SAVED_KEY] : []);
      }
    } catch { /* ignore */ }
    return new Set();
  }

  async function persistSavedSet(set) {
    try {
      if (globalThis.chrome && chrome.storage && chrome.storage.local) {
        await chrome.storage.local.set({ [SAVED_KEY]: [...set].slice(-20000) });
      }
    } catch { /* ignore */ }
  }

  function findScroller() {
    const list = document.querySelector('[data-list-id="chat-messages"], ol[class*="scrollerInner_"], div[class*="messagesWrapper_"] ol');
    for (let cur = list; cur && cur !== document.body; cur = cur.parentElement) {
      const cs = getComputedStyle(cur);
      if (/(auto|scroll)/.test(cs.overflowY || "") && cur.scrollHeight > cur.clientHeight + 20) return cur;
    }
    return document.querySelector('div[class*="scroller_"][class*="managedReactiveScroller_"], main div[class*="scroller_"]');
  }

  function findSidebarScroller() {
    const nav = document.querySelector('nav[aria-label*="Channels"], nav[aria-label*="channels"], nav[aria-label*="Private channels"], nav[aria-label*="Direct Messages"]');
    if (!nav) return null;
    for (const cand of [nav.querySelector('div[class*="scroller_"]'), nav.querySelector('[id="channels"]'), nav]) {
      if (!cand) continue;
      const cs = getComputedStyle(cand);
      if (/(auto|scroll)/.test(cs.overflowY || "") && cand.scrollHeight > cand.clientHeight + 20) return cand;
    }
    return null;
  }

  function classifyCat(item) {
    const u = String((item && item.url) || "");
    if (PB.categorizeArbitraryMedia) {
      const c = PB.categorizeArbitraryMedia({ url: u, kind: item && item.kind });
      return c === "gif" ? "image" : c;
    }
    const k = PB.classifyMediaKind ? PB.classifyMediaKind({ url: u, kind: item && item.kind }) : (item && item.kind);
    if (k === "whitepaper" || k === "document") return "document";
    if (k === "model3d") return "model3d";
    if (k === "dataset") return "dataset";
    if (k === "video") return "video";
    if (k === "audio") return "audio";
    return "image";
  }

  function collectVisible(msgMap, mediaMap, respectFilters = true) {
    let added = 0;
    const sel = PBQuickSites.DISCORD_MSG_SEL || 'li[id^="chat-messages-"], [data-list-item-id^="chat-messages___"]';
    const nodes = document.querySelectorAll(sel);
    for (const node of nodes) {
      const meta = PBQuickSites.discordMessageMeta(node);
      if (!meta || !meta.fields || !meta.fields.message_id) continue;
      const mid = meta.fields.message_id;
      const { items } = PBQuickSites.discordMessageMedia(node, { includeSmall });
      if (!msgMap.has(mid)) {
        msgMap.set(mid, {
          id: mid,
          author: meta.handle,
          postedAt: meta.postedAt,
          postUrl: meta.postUrl,
          text: meta.text || "",
          links: meta.links || [],
          threadLinks: meta.threadLinks || [],
          attachments: items.map((it) => ({ url: it.url, kind: it.kind, category: classifyCat(it), alt: it.alt || null })),
        });
        added++;
      }
      for (const it of items) {
        const c = classifyCat(it);
        if (respectFilters && !cats[c]) continue;
        if (it.url && !mediaMap.has(it.url)) {
          mediaMap.set(it.url, { ...it, category: c, messageId: mid, meta });
        }
      }
    }
    return added;
  }

  function refreshVisibleMedia() {
    const msgMap = new Map();
    const mediaMap = new Map();
    collectVisible(msgMap, mediaMap, false);
    visibleMediaCache = [...mediaMap.values()];
    return { messages: msgMap.size, media: visibleMediaCache.length };
  }

  function scanChannelsNow() {
    const list = PBQuickSites.discordDiscoverChannels ? PBQuickSites.discordDiscoverChannels(document) : [];
    const byId = new Map(discoveredChannels.map((c) => [c.channelId, c]));
    const ch = PBQuickSites.discordChannelInfo();
    // Reset list when switching servers
    if (discoveredChannels.length && discoveredChannels[0].guildId !== ch.guildId) {
      byId.clear();
      selectedChannelIds.clear();
    }
    for (const c of list) {
      byId.set(c.channelId, c);
      if (!selectedChannelIds.size) selectedChannelIds.add(c.channelId);
    }
    discoveredChannels = [...byId.values()];
    if (!selectedChannelIds.size && discoveredChannels.length) {
      for (const c of discoveredChannels) selectedChannelIds.add(c.channelId);
    }
    return discoveredChannels;
  }

  async function deepScanSidebar() {
    scanChannelsNow();
    const scroller = findSidebarScroller();
    if (!scroller) {
      render();
      return discoveredChannels;
    }
    const origTop = scroller.scrollTop;
    const merged = new Map(discoveredChannels.map((c) => [c.channelId, c]));
    scroller.scrollTop = 0;
    await sleep(220);
    for (let step = 0; step < 50; step++) {
      for (const c of (PBQuickSites.discordDiscoverChannels ? PBQuickSites.discordDiscoverChannels(document) : [])) {
        merged.set(c.channelId, c);
      }
      const next = scroller.scrollTop + Math.max(240, Math.round(scroller.clientHeight * 0.8));
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) break;
      scroller.scrollTop = next;
      scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
      await sleep(200);
    }
    scroller.scrollTop = origTop;
    discoveredChannels = [...merged.values()];
    selectedChannelIds = new Set(discoveredChannels.map((c) => c.channelId));
    stats.status = `Discovered ${discoveredChannels.length} channels in ${PBQuickSites.discordServerInfo().serverName}`;
    render();
    return discoveredChannels;
  }

  function buildDigest(ch, messages, mediaList) {
    const citations = new Set();
    const equations = [];
    const claims = [];
    const threads = new Set();
    const byCat = { image: 0, video: 0, audio: 0, document: 0, model3d: 0, dataset: 0 };
    for (const m of mediaList) byCat[m.category] = (byCat[m.category] || 0) + 1;
    for (const msg of messages) {
      for (const u of msg.links || []) citations.add(u);
      for (const t of msg.threadLinks || []) threads.add(t);
      for (const line of String(msg.text || "").split(/\r?\n/)) {
        const s = line.trim();
        if (!s) continue;
        for (const m of s.matchAll(/https?:\/\/[^\s)>\]"']+/g)) citations.add(m[0]);
        for (const m of s.matchAll(/arXiv:\d{4}\.\d{4,5}(?:v\d+)?/gi)) citations.add(m[0]);
        for (const m of s.matchAll(/\$\$([^$]+)\$\$|\$([^$\n]{3,120})\$/g)) equations.push({ messageId: msg.id, expr: (m[1] || m[2]).trim() });
        if (/\b(\d+(?:\.\d+)?x|\d+(?:\.\d+)?%|\d+\/\d+)\b/.test(s) && s.length >= 20 && s.length <= 260 && claims.length < 160) {
          claims.push({ messageId: msg.id, author: msg.author, text: s });
        }
      }
    }
    return {
      schema: "cmmns-discord-channel-digest/1",
      site: "discord",
      guild_id: ch.guildId,
      server_name: ch.serverName,
      channel_id: ch.channelId || "unknown",
      channel_name: ch.channelName,
      captured_utc: new Date().toISOString(),
      message_count: messages.length,
      media_count: mediaList.length,
      media_by_category: byCat,
      thread_links: [...threads].sort(),
      citations: [...citations].sort(),
      equations,
      claims,
      harrington_tri_channel: {
        schema: "harrington-tri-channel/1",
        channel_1_zone_spec: {
          modality: "discord_channel_archive",
          server: ch.serverName,
          channel: ch.channelName,
          counts: { messages: messages.length, media: mediaList.length, citations: citations.size, equations: equations.length },
          negative_invariants: ["no_emoji_or_avatar_noise_unless_requested", "no_dropped_signed_cdn_tokens", "no_unattributed_messages"],
        },
        channel_2_ground_truth_anchor: {
          channel_url: location.href,
          first_message_id: messages[0] ? messages[0].id : null,
          last_message_id: messages.length ? messages[messages.length - 1].id : null,
        },
        channel_3_executable_sketch_ready: true,
      },
      workflow_hints: ["civic_audit", "distill_media", "research_verify"],
      deconstruct_ready: true,
    };
  }

  async function captureActiveChannel({ scrollHistory = true, libraryPrefix = null, savedSet = null } = {}) {
    if (!(globalThis.chrome && chrome.runtime && chrome.runtime.id)) {
      PBQuickToast.show("CMMNS was updated. Reload Discord and try again.", { tone: "no", stay: 8000 });
      return null;
    }
    const ch = PBQuickSites.discordChannelInfo();
    if (!ch.channelId) {
      stats.status = "Open any Discord channel or DM first, or use the Server tab.";
      render();
      return null;
    }
    const known = savedSet || (skipDuplicates ? await loadSavedSet() : new Set());
    const srvSlug = slug(ch.serverName);
    const chSlug = slug(ch.channelName);
    const libFolder = libraryPrefix ? `${libraryPrefix}/${chSlug}-${ch.channelId}` : `discord-${srvSlug}-${chSlug}-${ch.channelId}`;

    stats.server = ch.serverName;
    stats.channel = ch.channelName;
    stats.status = scrollHistory ? `Scrolling #${ch.channelName} history...` : `Capturing visible view in #${ch.channelName}...`;
    render();

    const msgMap = new Map();
    const mediaMap = new Map();
    const scroller = findScroller();
    collectVisible(msgMap, mediaMap, true);
    stats.messages = msgMap.size;
    stats.media = mediaMap.size;
    render();

    if (scrollHistory && scroller) {
      const [baseWait, jitter] = PACES[pace] || PACES.reading;
      let idle = 0, lastTop = -1, lastMsgCount = msgMap.size;
      for (let step = 0; step < 600 && !stopped && !skipChannel; step++) {
        while (paused && !stopped && !skipChannel) await sleep(350);
        if (stopped || skipChannel) break;
        if (maxMessages > 0 && msgMap.size >= maxMessages) break;
        const before = scroller.scrollTop;
        const jump = Math.max(520, Math.round(scroller.clientHeight * 1.5));
        scroller.scrollTop = Math.max(0, before - jump);
        scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
        await sleep(baseWait + Math.floor(Math.random() * jitter));
        collectVisible(msgMap, mediaMap, true);
        stats.messages = msgMap.size;
        stats.media = mediaMap.size;
        stats.status = `Scanning #${ch.channelName}: ${msgMap.size} msgs, ${mediaMap.size} media`;
        render();
        const unchanged = scroller.scrollTop === 0 && msgMap.size === lastMsgCount && scroller.scrollTop === lastTop;
        idle = unchanged ? idle + 1 : 0;
        lastTop = scroller.scrollTop;
        lastMsgCount = msgMap.size;
        if (idle >= 4) break;
      }
    }

    const messages = [...msgMap.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const mediaList = [...mediaMap.values()];
    const savedNames = [];
    let chSaved = 0, chSkipped = 0, chFailed = 0;

    for (let i = 0; i < mediaList.length; i++) {
      if (stopped || skipChannel) break;
      while (paused && !stopped && !skipChannel) await sleep(350);
      const item = mediaList[i];
      if (skipDuplicates && known.has(item.url)) {
        chSkipped++;
        stats.skipped++;
        stats.pct = Math.round(((i + 1) / Math.max(1, mediaList.length)) * 100);
        render();
        continue;
      }
      try {
        const res = await PBQuickSave.start(
          { kind: item.kind, url: item.url, meta: item.meta },
          { quiet: true, oneSidecar: true, study: sendToStudy, library: libFolder, index: i, total: mediaList.length, nameTag: item.messageId }
        );
        if (res && res.ok) {
          chSaved++;
          stats.saved++;
          known.add(item.url);
          savedNames.push(...(res.names || []));
        } else {
          chFailed++;
          stats.failed++;
        }
      } catch {
        chFailed++;
        stats.failed++;
      }
      stats.pct = Math.round(((i + 1) / Math.max(1, mediaList.length)) * 100);
      stats.status = `Downloading #${ch.channelName}: ${i + 1} of ${mediaList.length}`;
      render();
    }

    if (!savedSet && skipDuplicates) await persistSavedSet(known);

    const digest = buildDigest(ch, messages, mediaList);
    const enc = (s) => new TextEncoder().encode(s);
    const baseName = `${chSlug}-${ch.channelId}`;
    const mdLines = [
      "---",
      'format: "daylight.sidecar/1"',
      'site: "discord"',
      'adapter: "discord"',
      `server: ${JSON.stringify(ch.serverName)}`,
      `guild_id: ${JSON.stringify(ch.guildId)}`,
      `channel: ${JSON.stringify(ch.channelName)}`,
      `channel_id: ${JSON.stringify(ch.channelId)}`,
      `messages_captured: ${messages.length}`,
      `media_saved: ${chSaved}`,
      `media_skipped_duplicates: ${chSkipped}`,
      'workflow_hints: ["civic_audit","distill_media","research_verify"]',
      "deconstruct_ready: true",
      "---",
      "",
      `# ${ch.serverName}: #${ch.channelName}`,
      "",
      `- Messages captured: ${messages.length}`,
      `- Media downloaded: ${chSaved} (${chSkipped} duplicates skipped, ${chFailed} failed)`,
      `- Citations extracted: ${digest.citations.length}`,
      `- Equations extracted: ${digest.equations.length}`,
      `- Thread links discovered: ${digest.thread_links.length}`,
      "",
      "## Messages",
      "",
      ...messages.map((m) => `- **${m.author}** (${m.postedAt || m.id}): ${m.text || "[media only]"}${m.attachments.length ? ` [${m.attachments.length} attachment(s)]` : ""}`),
      "",
    ];
    try {
      if (cats.text) {
        await PBQuickSave.saveText(enc(JSON.stringify({ channel: ch, messages }, null, 2) + "\n"), "application/json", `${baseName}_messages.json`, "discord", sendToStudy, { library: libFolder, overwrite: true, noSaveAs: true });
        await PBQuickSave.saveText(enc(mdLines.join("\n")), "text/markdown", `${baseName}_channel.md`, "discord", sendToStudy, { library: libFolder, overwrite: true, noSaveAs: true });
      }
      await PBQuickSave.saveText(enc(JSON.stringify(digest, null, 2) + "\n"), "application/json", `${baseName}_study_digest.json`, "discord", sendToStudy, { library: libFolder, overwrite: true, noSaveAs: true });
      const manifestLines = mediaList.map((m, idx) => JSON.stringify({
        format: "cmmns.discord/1", id: m.messageId, guild_id: ch.guildId, server_name: ch.serverName, channel_id: ch.channelId,
        channel_name: ch.channelName, category: m.category, url: m.url, file: savedNames[idx] || null, author: m.meta && m.meta.handle,
      })).join("\n") + (mediaList.length ? "\n" : "");
      const mName = PB.manifestFilename ? PB.manifestFilename(Date.now() % 9999) : `manifest-${Date.now()}.jsonl`;
      await PBQuickSave.saveText(enc(manifestLines), "application/x-ndjson", mName, "discord", sendToStudy, { library: libFolder, overwrite: false, noSaveAs: true });
    } catch (e) {
      console.warn("[cmmns] discord channel metadata write error", e);
    }
    return { ch, messages: messages.length, media: mediaList.length, saved: chSaved, skipped: chSkipped, failed: chFailed, digest };
  }

  async function downloadAllChannel(scrollHistory = true) {
    if (running) return;
    running = true; runningMode = "channel"; paused = false; stopped = false; skipChannel = false;
    stats = { server: PBQuickSites.discordServerInfo().serverName, channel: PBQuickSites.discordChannelInfo().channelName, channelIdx: 1, channelTotal: 1, messages: 0, media: 0, saved: 0, skipped: 0, failed: 0, status: "Starting...", pct: 0 };
    render();
    try {
      const res = await captureActiveChannel({ scrollHistory });
      if (res) {
        stats.status = stopped
          ? `Stopped: ${res.saved} files, ${res.messages} msgs`
          : `Done: ${res.saved} files saved, ${res.skipped} skipped, ${res.messages} msgs`;
        PBQuickToast.show(`Discord #${res.ch.channelName}: saved ${res.saved} files and ${res.messages} messages${sendToStudy ? " to Study" : ""}.`, { tone: "ok", stay: 9000 });
      }
    } finally {
      running = false; runningMode = null; stats.pct = 100;
      render();
    }
  }

  async function navigateToChannel(ch) {
    const targetPath = `/channels/${ch.guildId}/${ch.channelId}`;
    if (location.pathname.startsWith(targetPath)) return true;
    const anchor = document.querySelector(`a[href="${targetPath}"], a[href^="${targetPath}/"]`);
    if (anchor) {
      anchor.scrollIntoView({ block: "nearest" });
      anchor.click();
    } else {
      history.pushState({}, "", targetPath);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
    for (let i = 0; i < 30; i++) {
      await sleep(250);
      if (location.pathname.startsWith(targetPath)) {
        await sleep(800);
        return true;
      }
    }
    return location.pathname.startsWith(targetPath);
  }

  async function downloadSelectedServerChannels() {
    if (running) return;
    if (!discoveredChannels.length) scanChannelsNow();
    const queue = discoveredChannels.filter((c) => selectedChannelIds.has(c.channelId));
    if (!queue.length) {
      stats.status = "Select at least one channel first.";
      render();
      return;
    }
    const srv = PBQuickSites.discordServerInfo();
    const serverFolder = `discord-server-${slug(srv.serverName)}-${srv.guildId}`;
    running = true; runningMode = "server"; paused = false; stopped = false; skipChannel = false;
    stats = { server: srv.serverName, channel: "", channelIdx: 0, channelTotal: queue.length, messages: 0, media: 0, saved: 0, skipped: 0, failed: 0, status: `Starting server archive (${queue.length} channels)...`, pct: 0 };
    render();

    const savedSet = skipDuplicates ? await loadSavedSet() : new Set();
    const summaries = [];
    try {
      for (let idx = 0; idx < queue.length && !stopped; idx++) {
        while (paused && !stopped) await sleep(350);
        if (stopped) break;
        skipChannel = false;
        const target = queue[idx];
        stats.channelIdx = idx + 1;
        stats.channel = target.name;
        stats.pct = Math.round((idx / queue.length) * 100);
        stats.status = `Opening channel ${idx + 1} of ${queue.length}: #${target.name}`;
        render();
        const ok = await navigateToChannel(target);
        if (!ok) {
          summaries.push({ channel_id: target.channelId, channel_name: target.name, ok: false, reason: "navigation_timeout" });
          continue;
        }
        const res = await captureActiveChannel({ scrollHistory: true, libraryPrefix: serverFolder, savedSet });
        if (res) {
          summaries.push({
            channel_id: res.ch.channelId,
            channel_name: res.ch.channelName,
            ok: true,
            messages: res.messages,
            media: res.media,
            saved: res.saved,
            skipped: res.skipped,
            failed: res.failed,
            citations: res.digest.citations.length,
            equations: res.digest.equations.length,
          });
        }
      }
      if (skipDuplicates) await persistSavedSet(savedSet);

      const serverIndex = {
        schema: "cmmns-discord-server-archive/1",
        guild_id: srv.guildId,
        server_name: srv.serverName,
        captured_utc: new Date().toISOString(),
        channels_requested: queue.length,
        channels_captured: summaries.filter((s) => s.ok).length,
        total_messages: summaries.reduce((n, s) => n + (s.messages || 0), 0),
        total_media_saved: stats.saved,
        total_duplicates_skipped: stats.skipped,
        total_failed: stats.failed,
        channels: summaries,
        workflow_hints: ["civic_audit", "distill_media", "research_verify"],
        deconstruct_ready: true,
      };
      const enc = (s) => new TextEncoder().encode(s);
      const sBase = `${slug(srv.serverName)}-${srv.guildId}`;
      const md = [
        "---",
        'format: "daylight.sidecar/1"',
        'site: "discord"',
        'adapter: "discord-server"',
        `server: ${JSON.stringify(srv.serverName)}`,
        `guild_id: ${JSON.stringify(srv.guildId)}`,
        `channels_captured: ${serverIndex.channels_captured}`,
        `total_messages: ${serverIndex.total_messages}`,
        `total_media_saved: ${serverIndex.total_media_saved}`,
        "deconstruct_ready: true",
        "---",
        "",
        `# Discord Server Archive: ${srv.serverName}`,
        "",
        `- Channels archived: ${serverIndex.channels_captured} of ${queue.length}`,
        `- Total messages: ${serverIndex.total_messages}`,
        `- Total media saved: ${serverIndex.total_media_saved} (${serverIndex.total_duplicates_skipped} duplicates skipped)`,
        "",
        "## Channels",
        "",
        ...summaries.map((s) => s.ok ? `- #${s.channel_name}: ${s.messages} msgs, ${s.saved} media saved, ${s.citations} citations` : `- #${s.channel_name}: skipped (${s.reason})`),
        "",
      ].join("\n");
      await PBQuickSave.saveText(enc(JSON.stringify(serverIndex, null, 2) + "\n"), "application/json", `${sBase}_server_index.json`, "discord", sendToStudy, { library: serverFolder, overwrite: true, noSaveAs: true }).catch(() => {});
      await PBQuickSave.saveText(enc(md), "text/markdown", `${sBase}_server.md`, "discord", sendToStudy, { library: serverFolder, overwrite: true, noSaveAs: true }).catch(() => {});

      stats.status = stopped
        ? `Server archive stopped (${summaries.length}/${queue.length} channels, ${stats.saved} files)`
        : `Server archive complete: ${serverIndex.channels_captured} channels, ${stats.saved} files saved`;
      PBQuickToast.show(`Discord server ${srv.serverName}: archived ${serverIndex.channels_captured} channels and ${stats.saved} files.`, { tone: "ok", stay: 10000 });
    } finally {
      running = false; runningMode = null; stats.pct = 100;
      render();
    }
  }

  function mountHost() {
    if (host && host.isConnected) return;
    host = document.createElement("daylight-discord-ui");
    host.setAttribute("popover", "manual");
    root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = CSS;
    container = document.createElement("div");
    root.append(style, container);
    for (const ev of ["pointerdown", "mousedown", "click", "keydown", "keyup"]) {
      host.addEventListener(ev, (e) => e.stopPropagation());
    }
    document.documentElement.append(host);
    try { host.showPopover(); } catch { /* fallback to fixed z-index */ }
  }

  function raiseHost() {
    if (!host || !host.isConnected) return;
    try { if (!host.matches(":popover-open")) host.showPopover(); } catch { /* ignore */ }
  }

  // Injects a clean native-feeling "Download All" button into Discord's channel header toolbar.
  function syncToolbarButton() {
    const toolbar = document.querySelector('section[aria-label="Channel header"] [class*="toolbar_"], header [class*="toolbar_"], div[class*="title_"] [class*="toolbar_"]');
    if (!toolbar) return;
    let btn = toolbar.querySelector("[data-cmmns-discord-btn]");
    if (btn) return;
    btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("data-cmmns-discord-btn", "1");
    btn.textContent = "CMMNS Download All";
    btn.title = "Open The Commons Discord Server, Channel, and Media Downloader";
    btn.style.cssText = "margin-right:8px;padding:4px 10px;border-radius:3px;border:1px solid #6f6a61;background:#ece5d6;color:#0e1014;font:700 12px/1.2 system-ui,sans-serif;cursor:pointer;white-space:nowrap;";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      setOpen(!open);
    });
    toolbar.prepend(btn);
  }

  function makeCheck(label, checked, onChange) {
    const l = el("label", "chk");
    const c = el("input");
    c.type = "checkbox"; c.checked = checked;
    c.addEventListener("change", () => { onChange(c.checked); });
    l.append(c, label);
    return l;
  }

  function makeBtn(label, cls, fn, disabled = false) {
    const b = el("button", cls, label);
    b.type = "button";
    b.disabled = !!disabled;
    b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
    return b;
  }

  function renderChannelTab(body, ch, vis) {
    const box = el("div", "status-box");
    const loc = ch.channelId ? `${ch.serverName}: #${ch.channelName}` : `${ch.serverName} (select a channel or switch to Server tab)`;
    box.append(
      el("div", "status-line", running ? stats.status : loc),
      el("div", "status-meta", running
        ? `Messages: ${stats.messages} | Media: ${stats.media} | Saved: ${stats.saved} | Skipped: ${stats.skipped} | Failed: ${stats.failed}`
        : `Visible on screen: ${vis.messages} msgs, ${vis.media} media files | Status: ${stats.status}`)
    );
    if (running) {
      const p = el("div", "progress");
      const pf = el("div", "progress-fill");
      pf.style.width = `${Math.max(5, Math.min(100, stats.pct))}%`;
      p.append(pf);
      box.append(p);
    }
    body.append(box);

    const grid = el("div", "grid-checks");
    grid.append(
      makeCheck("Images & GIFs", cats.image, (v) => { cats.image = v; }),
      makeCheck("Videos", cats.video, (v) => { cats.video = v; }),
      makeCheck("Audio & Voice", cats.audio, (v) => { cats.audio = v; }),
      makeCheck("Papers & PDFs", cats.document, (v) => { cats.document = v; }),
      makeCheck("3D & HDRI", cats.model3d, (v) => { cats.model3d = v; }),
      makeCheck("Datasets & Code", cats.dataset, (v) => { cats.dataset = v; }),
      makeCheck("Messages & Transcript", cats.text, (v) => { cats.text = v; }),
      makeCheck("Emojis & Avatars", includeSmall, (v) => { includeSmall = v; })
    );
    body.append(grid);

    const optsRow = el("div", "grid-checks");
    optsRow.append(
      makeCheck("Route to Study Pipeline", sendToStudy, (v) => { sendToStudy = v; }),
      makeCheck("Skip Saved Duplicates", skipDuplicates, (v) => { skipDuplicates = v; })
    );
    body.append(optsRow);

    const limitRow = el("div", "field");
    limitRow.append(el("span", null, "Channel history depth"));
    const limitSel = el("select");
    for (const [val, lbl] of [["0", "All messages (full history)"], ["500", "Up to 500 messages"], ["2000", "Up to 2,000 messages"], ["10000", "Up to 10,000 messages"]]) {
      const o = el("option", null, lbl); o.value = val; limitSel.append(o);
    }
    limitSel.value = String(maxMessages);
    limitSel.addEventListener("change", () => { maxMessages = Number(limitSel.value) || 0; });
    limitRow.append(limitSel);
    body.append(limitRow);

    const paceRow = el("div", "field");
    paceRow.append(el("span", null, "Scroll pace"));
    const paceSel = el("select");
    for (const [val, lbl] of [["careful", "Careful (slowest)"], ["reading", "Reading (recommended)"], ["fast", "Fast"]]) {
      const o = el("option", null, lbl); o.value = val; paceSel.append(o);
    }
    paceSel.value = pace;
    paceSel.addEventListener("change", () => { pace = paceSel.value; });
    paceRow.append(paceSel);
    body.append(paceRow);

    const acts = el("div", "row");
    if (running) {
      acts.append(
        makeBtn(paused ? "Resume" : "Pause", "btn", () => { paused = !paused; render(); }),
        makeBtn("Stop", "btn danger", () => { stopped = true; render(); })
      );
    } else {
      acts.append(
        makeBtn("Download All in Channel", "btn primary", () => { downloadAllChannel(true).catch((e) => PBQuickToast.show(`Discord capture error: ${e.message}`, { tone: "no", stay: 8000 })); }, !ch.channelId),
        makeBtn("Capture Visible Screen", "btn", () => { downloadAllChannel(false).catch((e) => PBQuickToast.show(`Discord capture error: ${e.message}`, { tone: "no", stay: 8000 })); }, !ch.channelId)
      );
    }
    body.append(acts);
    body.append(el("div", "foot-note", "Upgrades resized Discord proxy links back to original CDN resolution and writes daylight.sidecar/1 notes, messages.json, manifest JSONL, and study digests."));
  }

  function renderServerTab(body, ch) {
    if (!discoveredChannels.length || (discoveredChannels[0] && discoveredChannels[0].guildId !== ch.guildId)) scanChannelsNow();
    const box = el("div", "status-box");
    const selCount = discoveredChannels.filter((c) => selectedChannelIds.has(c.channelId)).length;
    box.append(
      el("div", "status-line", running && runningMode === "server" ? stats.status : `Server: ${ch.serverName}`),
      el("div", "status-meta", running && runningMode === "server"
        ? `Channel ${stats.channelIdx} of ${stats.channelTotal} | Saved: ${stats.saved} | Skipped: ${stats.skipped} | Failed: ${stats.failed}`
        : `${discoveredChannels.length} channels discovered, ${selCount} selected`)
    );
    if (running && runningMode === "server") {
      const p = el("div", "progress");
      const pf = el("div", "progress-fill");
      pf.style.width = `${Math.max(5, Math.min(100, stats.pct))}%`;
      p.append(pf);
      box.append(p);
    }
    body.append(box);

    const tools = el("div", "row");
    const search = el("input");
    search.type = "search";
    search.placeholder = "Filter channels...";
    search.value = serverSearch;
    search.addEventListener("input", () => { serverSearch = search.value; render(); });
    tools.append(
      search,
      makeBtn("Scan", "btn", () => { scanChannelsNow(); render(); }, running),
      makeBtn("Deep Scan Sidebar", "btn", () => { deepScanSidebar().catch(() => {}); }, running)
    );
    body.append(tools);

    const selRow = el("div", "row");
    selRow.append(
      makeBtn("Select All", "btn", () => { selectedChannelIds = new Set(discoveredChannels.map((c) => c.channelId)); render(); }, running),
      makeBtn("Clear", "btn", () => { selectedChannelIds.clear(); render(); }, running)
    );
    body.append(selRow);

    const list = el("div", "list");
    const q = serverSearch.trim().toLowerCase();
    const shown = discoveredChannels.filter((c) => !q || c.name.toLowerCase().includes(q) || c.kind.includes(q));
    if (!shown.length) {
      list.append(el("div", "empty", "No channels found in the sidebar yet. Click a server on the left, then click Deep Scan Sidebar."));
    } else {
      for (const c of shown) {
        const row = el("div", "list-item");
        const lbl = el("label");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = selectedChannelIds.has(c.channelId);
        cb.disabled = running;
        cb.addEventListener("change", () => {
          if (cb.checked) selectedChannelIds.add(c.channelId);
          else selectedChannelIds.delete(c.channelId);
          render();
        });
        lbl.append(cb, el("span", "list-name", `${c.kind === "dm" ? "@" : "#"}${c.name}`));
        row.append(lbl, el("span", "kind-tag", c.kind));
        list.append(row);
      }
    }
    body.append(list);

    const acts = el("div", "row");
    if (running && runningMode === "server") {
      acts.append(
        makeBtn(paused ? "Resume" : "Pause", "btn", () => { paused = !paused; render(); }),
        makeBtn("Skip Channel", "btn", () => { skipChannel = true; render(); }),
        makeBtn("Stop Server Archive", "btn danger", () => { stopped = true; render(); })
      );
    } else {
      acts.append(
        makeBtn(`Download Entire Server (${selCount} Channels)`, "btn primary", () => { downloadSelectedServerChannels().catch((e) => PBQuickToast.show(`Server archive error: ${e.message}`, { tone: "no", stay: 8000 })); }, running || !selCount)
      );
    }
    body.append(acts);
  }

  function renderMediaTab(body) {
    refreshVisibleMedia();
    const row = el("div", "row");
    row.append(
      makeBtn("Refresh Visible Media", "btn", () => { refreshVisibleMedia(); render(); }),
      makeBtn(`Download All Visible (${visibleMediaCache.length})`, "btn primary", async () => {
        for (let i = 0; i < visibleMediaCache.length; i++) {
          const item = visibleMediaCache[i];
          await PBQuickSave.start({ kind: item.kind, url: item.url, meta: item.meta }, { quiet: true, oneSidecar: true, study: sendToStudy, index: i, total: visibleMediaCache.length, nameTag: item.messageId }).catch(() => {});
        }
        PBQuickToast.show(`Saved ${visibleMediaCache.length} visible Discord media items.`, { tone: "ok", stay: 7000 });
      }, !visibleMediaCache.length)
    );
    body.append(row);

    const list = el("div", "list");
    if (!visibleMediaCache.length) {
      list.append(el("div", "empty", "No attachments or embeds currently visible in this channel view. Scroll the channel or switch to Channel tab to crawl full history."));
    } else {
      for (const item of visibleMediaCache.slice(0, 120)) {
        const li = el("div", "list-item");
        const base = (() => { try { return decodeURIComponent(new URL(item.url).pathname.split("/").pop() || "file"); } catch { return item.url.slice(0, 40); } })();
        li.append(
          el("span", "kind-tag", item.category),
          el("span", "list-name", `${item.meta && item.meta.handle ? item.meta.handle + ": " : ""}${base}`),
          makeBtn("Download", "btn", () => {
            PBQuickSave.start({ kind: item.kind, url: item.url, meta: item.meta }, { study: sendToStudy, nameTag: item.messageId }).catch(() => {});
          })
        );
        list.append(li);
      }
    }
    body.append(list);
  }

  function renderToolsTab(body) {
    const box = el("div", "status-box");
    box.append(
      el("div", "status-line", "The Commons Suite & Gather -> Distill"),
      el("div", "status-meta", "Open any Commons workbench or add this Discord channel to your investigation case.")
    );
    body.append(box);
    const acts = el("div", "row");
    acts.append(
      makeBtn("Add Channel to Case", "btn primary", () => {
        chrome.runtime.sendMessage({ type: "pb-universal-case-add" })
          .then(() => PBQuickToast.show("Added Discord channel URL to investigation case.", { tone: "ok", stay: 5000 }))
          .catch(() => {});
      }),
      makeBtn("Open Visual Media Workbench", "btn", () => {
        chrome.runtime.sendMessage({ type: "pb-universal-open-workbench" }).catch(() => {});
      })
    );
    body.append(acts);
    const grid = el("div", "grid-checks");
    const pages = [
      ["sidepanel", "Side Panel"],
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
      ["options.html", "Options"],
    ];
    for (const [page, lbl] of pages) {
      grid.append(makeBtn(lbl, "btn", () => {
        chrome.runtime.sendMessage({ type: "pb-open-ext-page", page }).catch(() => {});
      }));
    }
    body.append(grid);
  }

  function setOpen(nextOpen, tab = null) {
    open = !!nextOpen;
    if (tab && ["channel", "server", "media", "tools"].includes(tab)) activeTab = tab;
    if (open && activeTab === "server") scanChannelsNow();
    render();
    raiseHost();
  }

  function syncRelayStatus() {
    if (!(globalThis.chrome && chrome.runtime && chrome.runtime.sendMessage)) return;
    chrome.runtime.sendMessage({ type: "pb-workstation-relay-status" }).then((st) => {
      if (st && typeof st === "object") { relayState = st; if (open) render(); }
    }).catch(() => {});
  }

  async function toggleRelay() {
    if (!(globalThis.chrome && chrome.runtime && chrome.runtime.sendMessage)) return;
    const enable = !relayState.enabled;
    const st = await chrome.runtime.sendMessage({ type: "pb-workstation-relay-toggle", enable, userApproved: true }).catch(() => null);
    if (st && typeof st === "object") relayState = { ...relayState, ...st, connected: enable ? !!st.enabled : false };
    PBQuickToast.show(enable ? "Local MCP Relay enabled (127.0.0.1:19989). Member servers can now archive via your account session." : "Local MCP Relay disconnected.", { tone: "ok", stay: 7000 });
    render();
    setTimeout(syncRelayStatus, 800);
  }

  function render() {
    mountHost();
    raiseHost();
    syncToolbarButton();
    const ch = PBQuickSites.discordChannelInfo();
    const vis = refreshVisibleMedia();

    if (!open) {
      const dock = el("button", "dock");
      dock.type = "button";
      dock.setAttribute("aria-label", "Open The Commons Discord Server and Channel Downloader");
      const dot = el("span", "dock-dot" + (running ? " busy" : ""));
      const label = running
        ? `CMMNS Downloading (${stats.saved} saved)`
        : "CMMNS Download All";
      const sub = ch.channelId ? `#${ch.channelName}` : ch.serverName;
      dock.append(dot, el("span", null, label), el("span", "dock-sub", sub));
      dock.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); });
      container.replaceChildren(dock);
      return;
    }

    const drawer = el("section", "drawer");
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "The Commons Discord Archiver");

    const head = el("div", "head");
    const hLeft = el("div");
    hLeft.append(
      el("div", "title", "The Commons Discord Archiver"),
      el("div", "sub", ch.channelId ? `${ch.serverName} (#${ch.channelName})` : ch.serverName)
    );
    const hRight = el("div", "head-acts");
    const relayLbl = relayState.connected ? "MCP Relay: On" : relayState.enabled ? "MCP Relay: Waiting" : "MCP Relay: Off";
    hRight.append(
      makeBtn(relayLbl, "icon-btn", () => { toggleRelay().catch(() => {}); }),
      makeBtn("Minimize", "icon-btn", () => setOpen(false))
    );
    head.append(hLeft, hRight);

    const tabs = el("div", "tabs");
    for (const [id, lbl] of [["channel", "Channel"], ["server", "Entire Server"], ["media", `Media (${vis.media})`], ["tools", "Tools"]]) {
      const t = el("button", "tab" + (activeTab === id ? " on" : ""), lbl);
      t.type = "button";
      t.addEventListener("click", () => { activeTab = id; if (id === "server") scanChannelsNow(); render(); });
      tabs.append(t);
    }

    const body = el("div", "body");
    if (activeTab === "channel") renderChannelTab(body, ch, vis);
    else if (activeTab === "server") renderServerTab(body, ch);
    else if (activeTab === "media") renderMediaTab(body);
    else renderToolsTab(body);

    drawer.append(head, tabs, body);
    container.replaceChildren(drawer);
  }

  if (globalThis.chrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg) return false;
      if (msg.type === "pb-discord-toggle") {
        setOpen(msg.open !== undefined ? !!msg.open : !open, msg.tab || null);
        sendResponse({ ok: true, open, activeTab });
        return false;
      }
      if (msg.type === "pb-discord-status") {
        sendResponse({ ok: true, open, running, stats, channel: PBQuickSites.discordChannelInfo(), channels: scanChannelsNow().length });
        return false;
      }
      if (msg.type === "pb-discord-relay-run") {
        (async () => {
          if (Number(msg.maxMessages) > 0) maxMessages = Number(msg.maxMessages);
          if (msg.action === "discord_scan_server") {
            setOpen(true, "server");
            const chans = await deepScanSidebar();
            sendResponse({ ok: true, server: PBQuickSites.discordServerInfo(), channels: chans });
            return;
          }
          if (msg.action === "discord_archive_channel") {
            setOpen(true, "channel");
            if (msg.guildId && msg.channelId) await navigateToChannel({ guildId: msg.guildId, channelId: msg.channelId });
            downloadAllChannel(msg.scrollHistory !== false).catch(() => {});
            sendResponse({ ok: true, started: true, mode: "channel", channel: PBQuickSites.discordChannelInfo() });
            return;
          }
          if (msg.action === "discord_archive_server") {
            setOpen(true, "server");
            const chans = await deepScanSidebar();
            if (Array.isArray(msg.channelIds) && msg.channelIds.length) {
              selectedChannelIds = new Set(msg.channelIds.map(String));
            } else {
              selectedChannelIds = new Set(chans.map((c) => c.channelId));
            }
            downloadSelectedServerChannels().catch(() => {});
            sendResponse({ ok: true, started: true, mode: "server", server: PBQuickSites.discordServerInfo(), channels_selected: selectedChannelIds.size });
            return;
          }
          sendResponse({ ok: false, error: "unknown_discord_relay_action" });
        })().catch((e) => sendResponse({ ok: false, error: String(e && e.message || e) }));
        return true;
      }
      return false;
    });
  }
  syncRelayStatus();

  let lastHref = location.href;
  setInterval(() => {
    syncToolbarButton();
    if (location.href !== lastHref) {
      lastHref = location.href;
      render();
    }
  }, 900);

  if (globalThis.PBSettings) { PBSettings.ready.then(render); PBSettings.onChange(render); }
  render();

  return Object.freeze({
    render,
    setOpen,
    downloadAllChannel,
    downloadSelectedServerChannels,
    scanChannelsNow,
    deepScanSidebar,
    findScroller,
    collectVisible,
    buildDigest,
  });
})();
