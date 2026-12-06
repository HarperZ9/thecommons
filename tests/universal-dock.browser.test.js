// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// Real headless Chrome verification of The Commons Universal All-Website Top-Layer Suite Dock
// (src/ext/universal-dock.js) on an arbitrary non-social website: top-layer popover="manual"
// closed Shadow DOM mount, deep media scan & Download All + manifest JSONL, Gather -> Distill
// structural decomposition & Study bundle, and local Provenance/Rhetoric/Claims audit.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserSkip, CHROME, evaluate } from "./browser.js";
import { launch } from "../scripts/ocr/cdp.mjs";
import { PNG } from "./library-page.js";

const opts = { skip: browserSkip, timeout: 120000 };
const EXT = join(import.meta.dirname, "..", "src", "ext");

const STUB = `globalThis.__dl = [];
globalThis.__extPages = [];
globalThis.__caseInbox = [];
globalThis.__relayState = { enabled: false, connected: false, killed: false, wsUrl: "ws://127.0.0.1:19989/ws" };
globalThis.chrome = {
  runtime: {
    id: "test-universal-dock",
    onMessage: { addListener(fn) { globalThis.__onMsg = fn; } },
    sendMessage: async (m) => {
      if (m.type === "pb-universal-scan") {
        const scan = m.scrollSteps > 0 ? await PBMediaScan.scrollAndScan(m.scrollSteps) : PBMediaScan.scan(null);
        return { ok: true, scan };
      }
      if (m.type === "pb-universal-gather-inspect") {
        const rd = PBPageCapture.read({});
        const s = rd.summary;
        const txt = String(s.text || "");
        const words = txt.trim() ? txt.trim().split(/\\s+/).length : 0;
        const citations = [...new Set([...(s.links || []).filter((u) => /arxiv|doi|\\.pdf/i.test(u)), ...Array.from(txt.matchAll(/arXiv:\\d{4}\\.\\d{4,5}/gi), (x) => x[0])])];
        const equations = Array.from(txt.matchAll(/\\$([^$\\n]{3,120})\\$/g), (x) => x[1].trim());
        const claims = txt.split(/\\r?\\n+/).map((l) => l.trim()).filter((l) => l.length >= 20 && /\\b\\d+(?:\\.\\d+)?x\\b/.test(l));
        return {
          ok: true,
          summary: {
            url: s.url, host: s.host, title: s.title, textFrom: s.textFrom, words, chars: txt.length,
            headings: (s.structure && s.structure.headings ? s.structure.headings.length : 0),
            codeBlocks: (s.structure && s.structure.codeBlocks ? s.structure.codeBlocks.length : 0),
            tables: (s.structure && s.structure.tables ? s.structure.tables.length : 0),
            feeds: (s.feeds || []).length,
            dataIslands: (s.dataIslands || []).length,
            mediaCount: (s.media || []).length,
            citations, equations, claims,
          },
        };
      }
      if (m.type === "pb-universal-gather-save") {
        return { ok: true, message: "Saved study bundle (" + m.action + ")" };
      }
      if (m.type === "pb-universal-audit") {
        const blocks = PBGenericPage.blocks(document);
        const groups = PBGenericPage.groups(document);
        const checks = PB.genericChecks({ article: PB.pickArticle(blocks), comments: PB.pickComments(groups) });
        return {
          ok: true,
          audit: {
            domain: location.hostname,
            site: { owner: { owner: "Open Spectral Research Lab", type: "research", country: "US" }, state: [] },
            text: checks,
            claims: [{ rating: "verified", claim: "Spectral Fresnel test claim match" }],
          },
        };
      }
      if (m.type === "pb-universal-case-list") return { ok: true, list: __caseInbox };
      if (m.type === "pb-universal-case-add") {
        __caseInbox.push({ url: location.href, title: document.title, added: new Date().toISOString() });
        return { ok: true, list: __caseInbox };
      }
      if (m.type === "pb-open-ext-page") { __extPages.push(m.page); return { ok: true }; }
      if (m.type === "pb-workstation-relay-status") return __relayState;
      if (m.type === "pb-workstation-relay-toggle") {
        __relayState = { ...__relayState, enabled: !!m.enable, connected: !!m.enable };
        return __relayState;
      }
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

const ARBITRARY_PAGE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Spectral Water Rendering Study</title>
<link rel="alternate" type="application/atom+xml" href="https://research.example.org/feed.xml" title="Lab Feed">
<script type="application/ld+json">{"@type":"ScholarlyArticle","headline":"Spectral Water"}</script>
<script>${STUB}</script>
</head><body>
<main>
  <article>
    <h1>Spectral Water Caustics and Wet Porosity</h1>
    <p>Measured spectral scattering improves accuracy by 3.9x across grazing angles on arXiv:2612.04421 with exact Snell refraction $n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2$.</p>
    <p>Every surface is verified against path-traced reference plates and deterministic bit-exact shaders so numerical drift never enters the renderer.</p>
    <pre><code class="language-buildlang">fn fresnel(cos_t: f32) -> f32 { return 0.04 + 0.96 * pow(1.0 - cos_t, 5.0); }</code></pre>
    <table><thead><tr><th>Pass</th><th>Speedup</th></tr></thead><tbody><tr><td>Wavelet</td><td>4.2x</td></tr></tbody></table>
    <figure>
      <img src="https://cdn.example.org/media/water-thumb.png" data-original="https://cdn.example.org/media/water-full.png" width="1280" height="720" alt="Spectral water frame">
      <img src="https://cdn.example.org/tracker/pixel.gif" width="1" height="1" alt="">
    </figure>
    <p><a href="https://cdn.example.org/papers/spectral-water.pdf">Download Paper PDF</a></p>
    <p><a href="https://cdn.example.org/assets/buoy.glb">Download 3D Buoy GLB</a></p>
  </article>
</main>
<script src="/__ext/core.bundle.js"></script>
<script src="/__ext/media-scan.js"></script>
<script src="/__ext/quick-resolve.js"></script>
<script src="/__ext/page-capture.js"></script>
<script src="/__ext/generic-page.js"></script>
<script src="/__ext/universal-dock.js"></script>
</body></html>`;

let opened = 0;
async function withPage(targetUrl, html, fn) {
  const port = 18600 + ((process.pid * 71 + (opened++) * 211) % 2500);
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
        let body = Buffer.from(""), type = "text/plain", code = 200;
        if (u.pathname.startsWith("/__ext/")) { body = readFileSync(join(EXT, u.pathname.slice(7))); type = "text/javascript"; }
        else if (u.hostname === "cdn.example.org") {
          if (u.pathname.endsWith(".pdf")) { body = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n"); type = "application/pdf"; }
          else if (u.pathname.endsWith(".glb")) { body = Buffer.from("glTF\x02\x00\x00\x00\x0c\x00\x00\x00"); type = "model/gltf-binary"; }
          else { body = PNG; type = "image/png"; }
        } else {
          body = Buffer.from(html); type = "text/html; charset=utf-8";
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
    await cdp.send("Page.navigate", { url: targetUrl });
    for (let t = 0; t < 15000; t += 100) {
      if (await evaluate(cdp, "document.readyState === 'complete'")) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    await new Promise((r) => setTimeout(r, 250));
    await fn(cdp, requests);
  } finally {
    stop.done = true;
    await server;
    cdp.close();
  }
}

test("Universal Dock mounts top-layer closed Shadow DOM on arbitrary websites, scans & downloads all modalities, decomposes Gather -> Distill, and audits provenance", opts, () =>
  withPage("https://research.example.org/paper/spectral-water", ARBITRARY_PAGE_HTML, async (cdp, requests) => {
    const info = await evaluate(cdp, `(() => {
      const host = document.querySelector("daylight-universal-dock");
      return {
        hasApi: !!globalThis.PBUniversalDock,
        hasHost: !!host,
        popover: host && host.getAttribute("popover"),
        closedShadow: host ? host.shadowRoot === null : false,
      };
    })()`);
    assert.equal(info.hasApi, true);
    assert.equal(info.hasHost, true, "top-layer universal dock mounted on arbitrary site");
    assert.equal(info.popover, "manual");
    assert.equal(info.closedShadow, true, "uses closed Shadow DOM");

    // 1. Scan & Download All media (filtering 1x1 tracker pixel)
    const dlSummary = await evaluate(cdp, `PBUniversalDock.runScan(0).then(() => PBUniversalDock.downloadSelectedMedia()).then((r) => ({ r, dl: __dl }))`);
    assert.equal(dlSummary.r.saved, 3, "downloads full-res image, PDF paper, and 3D GLB while filtering 1x1 pixel");
    assert.ok(requests.includes("https://cdn.example.org/media/water-full.png"), "upgrades lazy data-original image");
    assert.ok(requests.includes("https://cdn.example.org/papers/spectral-water.pdf"), "downloads linked PDF paper");
    assert.ok(requests.includes("https://cdn.example.org/assets/buoy.glb"), "downloads linked 3D GLB model");
    assert.ok(!dlSummary.dl.some((d) => String(d.url || "").includes("pixel.gif")), "1x1 tracking pixel excluded by default");
    const manifestRec = dlSummary.dl.find((d) => d.filename && /^manifest-.*\.jsonl$/.test(d.filename));
    assert.ok(manifestRec && manifestRec.text, "emits collision-free manifest JSONL");

    // 2. Gather -> Distill live decomposition
    const gather = await evaluate(cdp, `PBUniversalDock.inspectGather()`);
    assert.ok(gather.words >= 20, "extracts article body words");
    assert.equal(gather.headings, 1);
    assert.equal(gather.codeBlocks, 1);
    assert.equal(gather.tables, 1);
    assert.equal(gather.feeds, 1);
    assert.ok(gather.citations.some((c) => /arXiv:2612\.04421/i.test(c)), "extracts arXiv citation");
    assert.equal(gather.equations.length, 1, "extracts LaTeX equation");
    assert.ok(gather.claims.length >= 1, "extracts quantitative speedup claim");

    // 3. Provenance, Rhetoric, and Local Claims Audit
    const audit = await evaluate(cdp, `PBUniversalDock.runProvenanceAudit()`);
    assert.equal(audit.domain, "research.example.org");
    assert.equal(audit.site.owner.owner, "Open Spectral Research Lab");
    assert.equal(audit.claims.length, 1);
  }));
