// Real headless Chrome verification of The Commons in-app Discord Server/Channel/Media Archiver
// (top-layer popover Shadow DOM + channel header toolbar button + multi-channel discovery +
// full-res CDN upgrade + message/media/digest/manifest export) and arbitrary-site deep scan.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserSkip, CHROME, evaluate } from "./browser.js";
import { launch } from "../scripts/ocr/cdp.mjs";
import { PNG } from "./library-page.js";

const opts = { skip: browserSkip, timeout: 120000 };
const EXT = join(import.meta.dirname, "..", "src", "ext");
const DISCORD_SCRIPTS = [
  "core.bundle.js", "guard.js", "quick-toast.js", "quick-resolve.js", "quick-instagram.js",
  "quick-sites.js", "quick-stream.js", "quick-gif.js", "quick-saved.js", "quick-handoff.js",
  "quick-fetch.js", "quick-save.js", "quick-capture.js", "capture-sites.js", "full-capture.js",
  "page-capture.js", "quick-text.js", "quick-inline.js", "discord-ui.js",
];

const STUB = `globalThis.__dl = [];
globalThis.chrome = {
  runtime: {
    id: "test-discord",
    onMessage: { addListener(fn) { globalThis.__onMsg = fn; } },
    sendMessage: async (m) => {
      if (m.type === "pb-qs-download" || m.type === "pb-qs-bytes") {
        const bytes = m.bytes ? new Uint8Array(m.bytes) : new Uint8Array(await (await fetch(m.url)).arrayBuffer());
        const text = /\\.(md|json|jsonl)$/.test(m.filename || "") ? new TextDecoder().decode(bytes) : null;
        __dl.push({ type: m.type, url: m.url || null, filename: m.filename, site: m.site, study: !!m.study, library: m.library || null, size: bytes.length, text });
        return { id: __dl.length, filename: m.filename };
      }
      return { ok: true };
    },
  },
  storage: {
    local: {
      get: async (k) => { const v = localStorage.getItem(k); return v ? { [k]: JSON.parse(v) } : {}; },
      set: async (o) => { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, JSON.stringify(v)); },
    },
  },
};`;

const DISCORD_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>#lighting | Graphics Guild | Discord</title>
<script>${STUB}</script>
</head><body>
<div id="app-mount" style="overflow:hidden;height:100vh;">
  <nav aria-label="Graphics Guild (server) Channels">
    <header><h2 class="guildName_abc">Graphics Guild</h2></header>
    <div class="scroller_nav" style="overflow-y:auto;height:300px;">
      <a href="/channels/999000111/222333444" aria-label="lighting (text channel)"><span class="channelName_1">lighting</span></a>
      <a href="/channels/999000111/222333555" aria-label="shaders (text channel)"><span class="channelName_1">shaders</span></a>
      <a href="/channels/999000111/222333666" aria-label="voice-lounge (voice channel)"><span class="channelName_1">voice-lounge</span></a>
      <a href="/channels/999000111/222333777" aria-label="papers (forum channel)"><span class="channelName_1">papers</span></a>
    </div>
  </nav>
  <section aria-label="Channel header">
    <h1 class="title_hdr">lighting</h1>
    <div class="toolbar_hdr"></div>
  </section>
  <main>
    <div class="scroller_chat managedReactiveScroller_chat" style="overflow-y:auto;height:400px;">
      <ol data-list-id="chat-messages" class="scrollerInner_chat">
        <li id="chat-messages-222333444-1300000000000000001">
          <h3><span class="username_u1">annekharrington</span></h3>
          <time datetime="2026-12-03T12:00:00.000Z"></time>
          <div id="message-content-1300000000000000001">Fresnel reflection check: $R_s = ((n_1 - n_2)/(n_1 + n_2))^2$ gives 3.9x better fidelity on arXiv:2612.01234</div>
          <div id="message-accessories-1300000000000000001">
            <a class="originalLink_1" href="https://media.discordapp.net/attachments/222333444/888/study_frame.png?ex=aa&is=bb&hm=cc&width=640&height=360">
              <img src="https://media.discordapp.net/attachments/222333444/888/study_frame.png?ex=aa&is=bb&hm=cc&width=640&height=360" width="640" height="360" alt="Komorebi study">
            </a>
            <a class="fileNameLink_1" href="https://cdn.discordapp.com/attachments/222333444/889/helmet.glb?ex=aa&is=bb&hm=cc">helmet.glb</a>
            <img src="https://cdn.discordapp.com/emojis/99999.png" width="22" height="22" alt=":smile:">
          </div>
        </li>
      </ol>
    </div>
  </main>
</div>
${DISCORD_SCRIPTS.map((s) => `<script src="/__dc/${s}"></script>`).join("\n")}
</body></html>`;

let opened = 0;
async function withDiscord(urlPath, fn) {
  const port = 18200 + ((process.pid * 53 + (opened++) * 197) % 3000);
  const cdp = await launch(port, { chrome: CHROME, args: process.platform === "linux" ? ["--no-sandbox"] : [], waitMs: 45000 });
  const stop = { done: false };
  const requests = [];
  const server = (async () => {
    let seen = 0;
    while (!stop.done) {
      for (; seen < cdp.events.length; seen++) {
        const e = cdp.events[seen];
        if (e.method !== "Fetch.requestPaused") continue;
        requests.push(e.params.request.url);
        const u = new URL(e.params.request.url);
        let body = Buffer.from(""), type = "text/plain", code = 404;
        if (u.pathname.startsWith("/__dc/")) { body = readFileSync(join(EXT, u.pathname.slice(6))); type = "text/javascript"; code = 200; }
        else if (u.hostname === "discord.com") { body = Buffer.from(DISCORD_HTML); type = "text/html; charset=utf-8"; code = 200; }
        else if (u.hostname.includes("discordapp")) {
          body = u.pathname.endsWith(".glb") ? Buffer.from("glTF\x02\x00\x00\x00\x0c\x00\x00\x00") : PNG;
          type = u.pathname.endsWith(".glb") ? "model/gltf-binary" : "image/png";
          code = 200;
        }
        cdp.send("Fetch.fulfillRequest", {
          requestId: e.params.requestId,
          responseCode: code,
          body: body.toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: type }, { name: "Access-Control-Allow-Origin", value: "*" }],
        }).catch(() => {});
      }
      await new Promise((r) => setTimeout(r, 10));
    }
  })();
  try {
    await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await cdp.send("Page.navigate", { url: `https://discord.com${urlPath}` });
    for (let t = 0; t < 15000; t += 100) {
      if (await evaluate(cdp, "document.readyState === 'complete' && !!globalThis.PBDiscordUi")) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    await fn(cdp, requests);
  } finally {
    stop.done = true;
    await server;
    cdp.close();
  }
}

test("Discord UI mounts top-layer host + toolbar button on channel route, discovers server channels, and downloads full-res media + Study bundle", opts, () => withDiscord("/channels/999000111/222333444", async (cdp, requests) => {
  const mounted = await evaluate(cdp, `(() => {
    const host = document.querySelector("daylight-discord-ui");
    const tbBtn = document.querySelector("[data-cmmns-discord-btn]");
    const chans = PBDiscordUi.scanChannelsNow();
    return {
      hasHost: !!host,
      popover: host && host.getAttribute("popover"),
      hasToolbarBtn: !!tbBtn,
      toolbarText: tbBtn && tbBtn.textContent,
      channelCount: chans.length,
      channelNames: chans.map((c) => c.name),
      serverName: PBQuickSites.discordServerInfo().serverName,
    };
  })()`);
  assert.equal(mounted.hasHost, true, "top-layer Discord UI host mounted");
  assert.equal(mounted.popover, "manual", "uses manual popover top-layer");
  assert.equal(mounted.hasToolbarBtn, true, "channel header toolbar button injected");
  assert.match(mounted.toolbarText, /CMMNS Download All/);
  assert.equal(mounted.serverName, "Graphics Guild");
  assert.deepEqual(mounted.channelNames, ["lighting", "shaders", "papers"], "discovers text + forum channels and skips voice-only");

  // Trigger Channel Download All (visible mode) and verify full-res CDN upgrade, emoji noise filtering, and sidecar/digest/manifest export.
  const dl = await evaluate(cdp, `PBDiscordUi.downloadAllChannel(false).then(() => __dl)`);
  assert.ok(requests.some((u) => u.startsWith("https://cdn.discordapp.com/attachments/222333444/888/study_frame.png") && !u.includes("width=640")), "fetches full-res upgraded cdn.discordapp.com image");
  assert.ok(requests.some((u) => u.startsWith("https://cdn.discordapp.com/attachments/222333444/889/helmet.glb")), "fetches 3D GLB attachment");

  const manifestRec = dl.find((d) => d.filename && /^manifest-.*\.jsonl$/.test(d.filename));
  assert.ok(manifestRec && manifestRec.text, "wrote collision-free manifest JSONL");
  const mRows = manifestRec.text.trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(mRows.some((r) => r.url.startsWith("https://cdn.discordapp.com/attachments/222333444/888/study_frame.png") && !r.url.includes("width=640")), "manifest records upgraded full-res CDN URL");
  assert.ok(mRows.some((r) => r.url.includes("helmet.glb") && r.category === "model3d"), "manifest classifies GLB as model3d");
  assert.ok(!mRows.some((r) => r.url.includes("/emojis/")), "filters out tiny UI emoji by default");

  const digestRec = dl.find((d) => d.filename && d.filename.endsWith("_study_digest.json"));
  assert.ok(digestRec && digestRec.text, "wrote study digest json");
  const digest = JSON.parse(digestRec.text);
  assert.equal(digest.schema, "cmmns-discord-channel-digest/1");
  assert.equal(digest.server_name, "Graphics Guild");
  assert.equal(digest.harrington_tri_channel.schema, "harrington-tri-channel/1");
  assert.ok(digest.equations.length >= 1, "extracted math equation");
  assert.ok(digest.citations.some((c) => /arXiv:2612\.01234/i.test(c)), "extracted arXiv citation");
  assert.ok(dl.some((d) => d.filename && d.filename.endsWith("_messages.json")), "wrote messages transcript");
  assert.ok(dl.some((d) => d.filename && d.filename.endsWith("_channel.md")), "wrote daylight.sidecar/1 channel note");
}));

test("Discord UI ALSO mounts visibly on /channels/@me home route (never hidden)", opts, () => withDiscord("/channels/@me", async (cdp) => {
  const res = await evaluate(cdp, `(() => {
    const host = document.querySelector("daylight-discord-ui");
    return { hasHost: !!host, openOk: (() => { PBDiscordUi.setOpen(true, "server"); return true; })() };
  })()`);
  assert.equal(res.hasHost, true, "Discord UI host stays visible on /channels/@me");
  assert.equal(res.openOk, true);
}));
