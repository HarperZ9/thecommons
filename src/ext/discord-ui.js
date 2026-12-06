// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// In-app Discord CMMNS UI & one-click "Download All" channel media + message + Study exporter.
// Renders directly inside Discord's web app (discord.com / ptb / canary) over the active channel.
// Walks the active channel's message scroller upward at human-paced intervals, collects every
// message, thread link, embed, and full-resolution attachment (filtering UI noise like tiny emojis
// and avatars by default), downloads every selected media file organized by category, and writes
// canonical daylight.sidecar/1 notes + messages.json + manifest-*.jsonl + deterministic study digest.
globalThis.PBDiscordUi = globalThis.PBDiscordUi || (() => {
  "use strict";
  if (!globalThis.PBQuickSites || !PBQuickSites.isDiscord) return null;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const slug = (s) => String(s || "channel").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64) || "channel";

  let bar = null;
  let running = false;
  let paused = false;
  let stopped = false;
  let includeSmall = false;
  let sendToStudy = true;
  const cats = { image: true, video: true, audio: true, doc3d: true, text: true };
  let stats = { channel: "", messages: 0, media: 0, saved: 0, failed: 0, status: "idle" };

  function onChannel() {
    return /^\/channels\/[^/]+\/[^/]+/.test(location.pathname);
  }

  function findScroller() {
    const list = document.querySelector('[data-list-id="chat-messages"], ol[class*="scrollerInner_"]');
    for (let cur = list; cur && cur !== document.body; cur = cur.parentElement) {
      const cs = getComputedStyle(cur);
      if (/(auto|scroll)/.test(cs.overflowY || "") && cur.scrollHeight > cur.clientHeight + 20) return cur;
    }
    return document.querySelector('div[class*="scroller_"][class*="managedReactiveScroller_"], main div[class*="scroller_"]');
  }

  function classifyCat(item) {
    const k = PB.classifyMediaKind ? PB.classifyMediaKind({ url: item.url, kind: item.kind }) : item.kind;
    if (k === "video") return "video";
    if (k === "audio") return "audio";
    if (k === "image" || item.kind === "gif") return "image";
    return "doc3d";
  }

  function collectVisible(msgMap, mediaMap) {
    let added = 0;
    const nodes = document.querySelectorAll('li[id^="chat-messages-"], [data-list-item-id^="chat-messages___"]');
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
          attachments: items.map((it) => ({ url: it.url, kind: it.kind, category: classifyCat(it), alt: it.alt || null })),
        });
        added++;
      }
      for (const it of items) {
        const c = classifyCat(it);
        if (!cats[c]) continue;
        if (it.url && !mediaMap.has(it.url)) {
          mediaMap.set(it.url, { ...it, category: c, messageId: mid, meta });
        }
      }
    }
    return added;
  }

  function buildDigest(ch, messages, mediaList) {
    const citations = new Set();
    const equations = [];
    const claims = [];
    const byCat = { image: 0, video: 0, audio: 0, doc3d: 0 };
    for (const m of mediaList) byCat[m.category] = (byCat[m.category] || 0) + 1;
    for (const msg of messages) {
      for (const u of msg.links || []) citations.add(u);
      for (const line of String(msg.text || "").split(/\r?\n/)) {
        const s = line.trim();
        if (!s) continue;
        for (const m of s.matchAll(/https?:\/\/[^\s)>\]"']+/g)) citations.add(m[0]);
        for (const m of s.matchAll(/arXiv:\d{4}\.\d{4,5}(?:v\d+)?/gi)) citations.add(m[0]);
        for (const m of s.matchAll(/\$\$([^$]+)\$\$|\$([^$\n]{3,120})\$/g)) equations.push({ messageId: msg.id, expr: (m[1] || m[2]).trim() });
        if (/\b(\d+(?:\.\d+)?x|\d+(?:\.\d+)?%|\d+\/\d+)\b/.test(s) && s.length >= 20 && s.length <= 260 && claims.length < 128) {
          claims.push({ messageId: msg.id, author: msg.author, text: s });
        }
      }
    }
    return {
      schema: "cmmns-discord-channel-digest/1",
      site: "discord",
      guild_id: ch.guildId,
      channel_id: ch.channelId,
      channel_name: ch.channelName,
      captured_utc: new Date().toISOString(),
      message_count: messages.length,
      media_count: mediaList.length,
      media_by_category: byCat,
      citations: [...citations].sort(),
      equations,
      claims,
      workflow_hints: ["civic_audit", "distill_media", "research_verify"],
      deconstruct_ready: true,
    };
  }

  async function downloadAllChannel() {
    if (running) return;
    if (!(globalThis.chrome && chrome.runtime && chrome.runtime.id)) {
      PBQuickToast.show("CMMNS was updated. Reload Discord and click Download All again.", { tone: "no", stay: 8000 });
      return;
    }
    const ch = PBQuickSites.discordChannelInfo();
    const libFolder = `discord-${slug(ch.channelName)}-${ch.channelId}`;
    running = true; paused = false; stopped = false;
    stats = { channel: ch.channelName, messages: 0, media: 0, saved: 0, failed: 0, status: "scanning channel history" };
    render();

    const msgMap = new Map();
    const mediaMap = new Map();
    const scroller = findScroller();
    collectVisible(msgMap, mediaMap);
    stats.messages = msgMap.size;
    stats.media = mediaMap.size;
    render();

    // Walk upward through channel history until top of channel or Stop pressed.
    let idle = 0, lastTop = -1, lastMsgCount = msgMap.size;
    for (let step = 0; step < 400 && !stopped; step++) {
      while (paused && !stopped) await sleep(400);
      if (stopped || !scroller) break;
      const before = scroller.scrollTop;
      const jump = Math.max(480, Math.round(scroller.clientHeight * 1.4));
      scroller.scrollTop = Math.max(0, before - jump);
      scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
      await sleep(750 + Math.floor(Math.random() * 450));
      collectVisible(msgMap, mediaMap);
      stats.messages = msgMap.size;
      stats.media = mediaMap.size;
      render();
      const unchanged = scroller.scrollTop === 0 && msgMap.size === lastMsgCount && scroller.scrollTop === lastTop;
      idle = unchanged ? idle + 1 : 0;
      lastTop = scroller.scrollTop;
      lastMsgCount = msgMap.size;
      if (idle >= 4) break;
    }

    const messages = [...msgMap.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const mediaList = [...mediaMap.values()];
    stats.status = `downloading ${mediaList.length} media files`;
    render();

    const savedNames = [];
    for (let i = 0; i < mediaList.length; i++) {
      if (stopped) break;
      while (paused && !stopped) await sleep(350);
      const item = mediaList[i];
      try {
        const res = await PBQuickSave.start(
          { kind: item.kind, url: item.url, meta: item.meta },
          { quiet: true, oneSidecar: true, study: sendToStudy, library: libFolder, index: i, total: mediaList.length, nameTag: item.messageId }
        );
        if (res && res.ok) { stats.saved++; savedNames.push(...(res.names || [])); }
        else stats.failed++;
      } catch {
        stats.failed++;
      }
      stats.status = `downloading ${i + 1}/${mediaList.length}`;
      render();
    }

    // Export full channel transcript, sidecar markdown, collision-free manifest, and deterministic study digest.
    const digest = buildDigest(ch, messages, mediaList);
    const enc = (s) => new TextEncoder().encode(s);
    const baseName = `${slug(ch.channelName)}-${ch.channelId}`;
    const mdLines = [
      "---",
      'format: "daylight.sidecar/1"',
      'site: "discord"',
      'adapter: "discord"',
      `channel: ${JSON.stringify(ch.channelName)}`,
      `channel_id: ${JSON.stringify(ch.channelId)}`,
      `guild_id: ${JSON.stringify(ch.guildId)}`,
      `messages_captured: ${messages.length}`,
      `media_saved: ${stats.saved}`,
      'workflow_hints: ["civic_audit","distill_media","research_verify"]',
      "deconstruct_ready: true",
      "---",
      "",
      `# Discord #${ch.channelName}`,
      "",
      `- Messages captured: ${messages.length}`,
      `- Media downloaded: ${stats.saved} (${stats.failed} failed)`,
      `- Citations extracted: ${digest.citations.length}`,
      `- Equations extracted: ${digest.equations.length}`,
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
        format: "cmmns.discord/1", id: m.messageId, channel_id: ch.channelId, guild_id: ch.guildId,
        category: m.category, url: m.url, file: savedNames[idx] || null, author: m.meta && m.meta.handle,
      })).join("\n") + (mediaList.length ? "\n" : "");
      const mName = PB.manifestFilename ? PB.manifestFilename(Date.now() % 9999) : `manifest-${Date.now()}.jsonl`;
      await PBQuickSave.saveText(enc(manifestLines), "application/x-ndjson", mName, "discord", sendToStudy, { library: libFolder, overwrite: false, noSaveAs: true });
    } catch (e) {
      console.warn("[cmmns] discord channel metadata write error", e);
    }

    running = false;
    stats.status = stopped ? `stopped (${stats.saved} files, ${messages.length} msgs)` : `done (${stats.saved} files, ${messages.length} msgs)`;
    PBQuickToast.show(`Discord #${ch.channelName}: saved ${stats.saved} media files and ${messages.length} messages${sendToStudy ? " to Study" : ""}.`, { tone: "ok", stay: 9000 });
    render();
  }

  function makeToggle(label, checked, onChange) {
    const l = el("label", "pb-lib-cap");
    const c = el("input");
    c.type = "checkbox"; c.checked = checked;
    c.addEventListener("change", () => { onChange(c.checked); });
    l.append(c, " " + label);
    return l;
  }

  function render() {
    const visible = onChannel() && (!globalThis.PBSettings || PBSettings.get().mediaButtons !== false);
    if (!visible && !running) { if (bar) { bar.remove(); bar = null; } return; }
    if (!bar) {
      bar = el("div", "pb-lib pb-discord");
      bar.setAttribute("role", "region");
      bar.setAttribute("aria-label", "CMMNS Discord Channel Capture");
      bar.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147482900;display:flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:760px;padding:8px 12px;border:1px solid #6f6a61;border-radius:3px;background:#0a0a0d;color:#ece5d6;font:500 12px/1.35 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.55);";
      document.documentElement.append(bar);
    }
    const ch = PBQuickSites.discordChannelInfo();
    const summary = running
      ? `CMMNS #${ch.channelName}: ${stats.messages} msgs, ${stats.media} media, ${stats.saved} saved (${stats.status})`
      : `CMMNS #${ch.channelName}${stats.status !== "idle" ? ` (${stats.status})` : ""}`;
    bar.replaceChildren(el("span", "pb-lib-count", summary));
    if (running) {
      const pBtn = el("button", "pb-lib-btn", paused ? "Resume" : "Pause");
      pBtn.type = "button"; pBtn.addEventListener("click", () => { paused = !paused; render(); });
      const sBtn = el("button", "pb-lib-btn", "Stop");
      sBtn.type = "button"; sBtn.addEventListener("click", () => { stopped = true; render(); });
      bar.append(pBtn, sBtn);
    } else {
      bar.append(
        makeToggle("Images", cats.image, (v) => { cats.image = v; }),
        makeToggle("Video", cats.video, (v) => { cats.video = v; }),
        makeToggle("Audio", cats.audio, (v) => { cats.audio = v; }),
        makeToggle("Docs/3D", cats.doc3d, (v) => { cats.doc3d = v; }),
        makeToggle("Messages", cats.text, (v) => { cats.text = v; }),
        makeToggle("Study", sendToStudy, (v) => { sendToStudy = v; }),
        makeToggle("Emojis", includeSmall, (v) => { includeSmall = v; })
      );
      const dlBtn = el("button", "pb-lib-btn", "Download All");
      dlBtn.type = "button";
      dlBtn.style.cssText = "padding:4px 10px;border:1px solid #ece5d6;background:#ece5d6;color:#0a0a0d;font-weight:700;cursor:pointer;border-radius:2px;";
      dlBtn.title = "Scrolls the full Discord channel, downloads all filtered media and messages, and emits a Study bundle";
      dlBtn.addEventListener("click", () => { downloadAllChannel().catch((e) => PBQuickToast.show(`Discord capture error: ${e.message}`, { tone: "no", stay: 8000 })); });
      bar.append(dlBtn);
    }
  }

  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) { lastHref = location.href; render(); }
  }, 800);
  if (globalThis.PBSettings) { PBSettings.ready.then(render); PBSettings.onChange(render); }
  render();
  return Object.freeze({ render, downloadAllChannel, findScroller, collectVisible, buildDigest });
})();
