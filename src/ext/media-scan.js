// Deep arbitrary-site media scanner injected on "Save media from this page", "Download all media
// & study", or "Save to CMMNS". Walks the entire document + open shadow roots, resolves highest-res
// <picture>/<source srcset>, lazy data-src/data-original/data-srcset attributes, <video>/<audio> +
// HLS/DASH streams, CSS background-image URLs, direct file/3D/PDF/dataset links, Open Graph,
// JSON-LD, and #__NEXT_DATA__ media URLs. Filters tiny tracking pixels, UI icons, and tiny GIFs by
// default while letting the user toggle them back in on the save page.
globalThis.PBMediaScan = globalThis.PBMediaScan || (() => {
  "use strict";
  const MAX = 600;
  const STREAM = /\.(m3u8|mpd)(?:$|[?#])/i;
  const DIRECT_MEDIA = /\.(mp4|webm|m4v|mov|mkv|gif|png|jpe?g|webp|avif|svg|hdr|exr|mp3|m4a|aac|ogg|opus|wav|flac|pdf|glb|gltf|obj|stl|usdz|bvh|csv|tsv|json|jsonl|parquet|zip)(?:$|[?#])/i;
  const NOISE_RE = /(?:^|[/?._-])(pixel|beacon|spacer|blank|1x1|tracking|analytics|doubleclick|favicon|apple-touch-icon|spinner|loader|loading|throbber|emoji|twemoji)(?:$|[/?._-])/i;
  const abs = (u) => { try { return new URL(String(u || "").trim(), location.href).href; } catch { return null; } };
  const okUrl = (u) => !!u && /^(https?:|data:image\/|blob:)/i.test(u);

  function parseSrcsetMax(srcset) {
    let bestUrl = null, bestW = 0;
    for (const part of String(srcset || "").split(",")) {
      const toks = part.trim().split(/\s+/);
      if (!toks[0]) continue;
      const u = abs(toks[0]);
      if (!u || !/^https?:/i.test(u)) continue;
      const desc = toks[1] || "1x";
      const w = desc.endsWith("w") ? parseFloat(desc) || 1 : desc.endsWith("x") ? (parseFloat(desc) || 1) * 1000 : 1;
      if (w >= bestW) { bestW = w; bestUrl = u; }
    }
    return { url: bestUrl, widthHint: bestW > 10 && bestW < 50000 ? Math.round(bestW) : null };
  }

  function classify(url, kindHint = "") {
    const u = String(url || "");
    if (kindHint === "video" || /\.(mp4|webm|m4v|mov|mkv|m3u8|mpd)(?:$|[?#])/i.test(u)) return "video";
    if (kindHint === "audio" || /\.(wav|flac|mp3|m4a|ogg|oga|opus|aac)(?:$|[?#])/i.test(u)) return "audio";
    if (/\.(pdf|epub|tex)(?:$|[?#])/i.test(u)) return "document";
    if (/\.(glb|gltf|obj|stl|usdz|bvh|hdr|exr)(?:$|[?#])/i.test(u)) return "model3d";
    if (/\.(csv|tsv|json|jsonl|parquet|zip)(?:$|[?#])/i.test(u)) return "dataset";
    if (kindHint === "gif" || /\.gif(?:$|[?#])/i.test(u)) return "gif";
    return "image";
  }

  function checkNoise(row) {
    const u = String(row.url || "");
    if (!u && !(row.streams && row.streams.length)) return { noise: true, reason: "no_url" };
    if (NOISE_RE.test(u)) return { noise: true, reason: "tracker_or_ui_chrome" };
    if (row.category === "video" || row.category === "audio" || row.category === "document" || row.category === "model3d" || row.category === "dataset") {
      return { noise: false, reason: null };
    }
    const w = Number(row.width) || 0, h = Number(row.height) || 0;
    if (w > 0 && h > 0 && Math.max(w, h) < 128) return { noise: true, reason: row.category === "gif" ? "tiny_ui_gif" : "small_ui_icon" };
    return { noise: false, reason: null };
  }

  function loaded() {
    let entries = [];
    try { entries = performance.getEntriesByType("resource").map((e) => e.name); } catch { /* no timing */ }
    const streams = [...new Set(entries.filter((u) => STREAM.test(u)))].map((url) => ({ type: /\.m3u8/i.test(url) ? "hls" : "dash", url }));
    const files = [...new Set(entries.filter((u) => DIRECT_MEDIA.test(u) && !STREAM.test(u)))];
    return { streams, files };
  }

  function upgradeUrl(raw) {
    if (!raw || !/^https?:/i.test(raw)) return raw;
    try {
      const u = new URL(raw, location.href);
      if (u.hostname === "media.discordapp.net" && /^\/attachments\//.test(u.pathname)) {
        u.hostname = "cdn.discordapp.com";
        for (const p of ["width", "height", "quality", "format"]) u.searchParams.delete(p);
      } else if (u.hostname === "pbs.twimg.com" && /^\/media\//.test(u.pathname)) {
        u.searchParams.set("name", "orig");
      }
      return u.toString();
    } catch { return raw; }
  }

  function imageRow(img, replaced) {
    const pic = img.parentElement && img.parentElement.tagName === "PICTURE" ? img.parentElement : null;
    const srcsets = [
      img.getAttribute("data-srcset"),
      img.getAttribute("srcset"),
      ...(pic ? [...pic.querySelectorAll("source")].map((s) => s.getAttribute("data-srcset") || s.getAttribute("srcset")) : []),
    ].filter(Boolean);
    let best = { url: null, widthHint: null };
    for (const ss of srcsets) {
      const cand = parseSrcsetMax(ss);
      if (cand.url && (cand.widthHint || 0) >= (best.widthHint || 0)) best = cand;
    }
    const lazy = img.getAttribute("data-original") || img.getAttribute("data-zoom-image") || img.getAttribute("data-large-file") || img.getAttribute("data-full-src") || img.getAttribute("data-full") || img.getAttribute("data-highres") || img.getAttribute("data-lazy-src") || img.getAttribute("data-src") || img.getAttribute("data-image");
    const linkWrap = img.closest("a[href]");
    const wrappedFull = linkWrap && /\.(png|jpe?g|webp|avif|gif|hdr|exr|svg)(?:$|[?#])/i.test(linkWrap.href) ? linkWrap.href : null;
    const upgraded = wrappedFull || best.url || lazy;
    const url = upgradeUrl(abs(upgraded || img.currentSrc || img.src));
    if (!okUrl(url) || url.startsWith("blob:")) return null;
    if (upgraded && replaced) {
      for (const low of [img.currentSrc, img.src]) {
        const lowAbs = abs(low);
        if (lowAbs && lowAbs !== url) replaced.add(lowAbs);
      }
    }
    const w = Math.max(best.widthHint || 0, img.naturalWidth || 0, img.width || 0) || null;
    const h = Math.max(img.naturalHeight || 0, img.height || 0) || null;
    const cat = classify(url);
    return { kind: cat === "gif" ? "gif" : "image", category: cat, url, width: w, height: h, alt: img.alt || null, protected: null, streams: [], source: wrappedFull ? "linked-full" : best.url ? "srcset-max" : lazy ? "lazy-attr" : "img" };
  }

  function mediaRow(el, net) {
    const kind = el.tagName === "AUDIO" ? "audio" : "video";
    const sources = [el.currentSrc, el.src, el.getAttribute("data-src"), ...[...el.querySelectorAll("source")].map((s) => s.src || s.getAttribute("data-src"))].filter(Boolean).map(abs).filter(Boolean);
    const direct = sources.find((u) => /^https?:/i.test(u) && !STREAM.test(u)) || null;
    const listed = sources.filter((u) => STREAM.test(u)).map((url) => ({ type: /\.m3u8/i.test(url) ? "hls" : "dash", url }));
    const drm = el.mediaKeys ? "The page plays this media through Encrypted Media Extensions (DRM)." : null;
    const streams = listed.length ? listed : !direct ? net.streams : [];
    return { kind, category: kind, url: direct, width: el.videoWidth || null, height: el.videoHeight || null, poster: el.poster ? abs(el.poster) : null,
      duration: Number.isFinite(el.duration) ? Math.round(el.duration * 10) / 10 : null, alt: el.getAttribute("aria-label") || el.title || null,
      protected: drm, streams, blob: sources.some((u) => u.startsWith("blob:")), source: kind };
  }

  function backgroundRows(el) {
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || bg === "none" || !bg.includes("url(")) return [];
    const r = el.getBoundingClientRect();
    const w = Math.round(r.width), h = Math.round(r.height);
    if (w < 128 && h < 128) return [];
    const out = [];
    for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      const url = abs(m[1]);
      if (!okUrl(url) || url.startsWith("blob:")) continue;
      const cat = classify(url);
      out.push({ kind: cat === "gif" ? "gif" : "image", category: cat, url, width: w || null, height: h || null, alt: null, protected: null, streams: [], background: true, source: "css-bg" });
    }
    return out;
  }

  function walkRoots(root, visit, depth = 0) {
    if (!root || depth > 4) return;
    visit(root);
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) walkRoots(el.shadowRoot, visit, depth + 1);
    }
  }

  function scanMetaAndIslands(add) {
    for (const m of document.querySelectorAll('meta[property="og:image"], meta[property="og:video"], meta[property="og:audio"], meta[name="twitter:image"], meta[name="twitter:player:stream"]')) {
      const u = abs(m.getAttribute("content"));
      if (!u || !/^https?:/i.test(u)) continue;
      const prop = (m.getAttribute("property") || m.getAttribute("name") || "").toLowerCase();
      const cat = prop.includes("video") ? "video" : prop.includes("audio") ? "audio" : classify(u);
      add({ kind: cat === "video" || cat === "audio" || cat === "gif" ? cat : "image", category: cat, url: u, width: null, height: null, alt: document.title || null, protected: null, streams: [], source: "meta-og" });
    }
    for (const s of document.querySelectorAll('script[type="application/ld+json"], script#__NEXT_DATA__, script[type="application/json"]')) {
      const txt = (s.textContent || "").slice(0, 250000);
      for (const m of txt.matchAll(/https?:\/\/[^"'\\\s<>]+\.(?:png|jpe?g|webp|avif|mp4|webm|mov|wav|flac|mp3|pdf|glb|gltf|hdr|exr|bvh|csv|parquet)(?:\?[^"'\\\s<>]*)?/gi)) {
        const u = abs(m[0]);
        if (!u) continue;
        const cat = classify(u);
        add({ kind: cat === "video" || cat === "audio" || cat === "gif" ? cat : cat === "image" ? "image" : "file", category: cat, url: u, width: null, height: null, alt: null, protected: null, streams: [], source: "json-island" });
      }
    }
  }

  function scan(target) {
    const net = loaded(), rows = [], seen = new Set(), replaced = new Set();
    const stemKey = (u) => { try { const x = new URL(u); return `${x.origin}${x.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.[a-z0-9]+$)/i, "")}`.toLowerCase(); } catch { return u; } };
    const add = (r) => {
      if (!r) return;
      const key = r.url || (r.streams && r.streams[0] && r.streams[0].url) || r.poster;
      if (!key) return;
      const sk = r.url ? stemKey(r.url) : key;
      if (seen.has(key) || seen.has(sk)) return;
      seen.add(key); seen.add(sk);
      const n = checkNoise(r);
      rows.push({ ...r, category: r.category || classify(r.url, r.kind), noise: n.noise, noiseReason: n.reason });
    };

    walkRoots(document, (root) => {
      for (const el of root.querySelectorAll("video, audio")) add(mediaRow(el, net));
      for (const img of root.querySelectorAll("img")) add(imageRow(img, replaced));
      for (const a of root.querySelectorAll("a[href]")) {
        const u = upgradeUrl(abs(a.getAttribute("href")));
        if (!u || !/^https?:/i.test(u) || !(a.hasAttribute("download") || DIRECT_MEDIA.test(u))) continue;
        const cat = classify(u);
        add({ kind: cat === "video" || cat === "audio" || cat === "gif" ? cat : cat === "image" ? "image" : "file", category: cat, url: u, width: null, height: null, alt: (a.textContent || "").trim().slice(0, 140) || null, protected: null, streams: [], source: "link-file" });
      }
      for (const obj of root.querySelectorAll("object[data], embed[src], link[rel='preload'][href]")) {
        const u = upgradeUrl(abs(obj.getAttribute("data") || obj.getAttribute("src") || obj.getAttribute("href")));
        if (!u || !/^https?:/i.test(u) || !DIRECT_MEDIA.test(u)) continue;
        const cat = classify(u);
        add({ kind: cat === "video" || cat === "audio" || cat === "gif" ? cat : cat === "image" ? "image" : "file", category: cat, url: u, width: null, height: null, alt: obj.getAttribute("title") || null, protected: null, streams: [], source: "embedded" });
      }
      let n = 0;
      for (const el of root.querySelectorAll("div, section, figure, article, main, a, span, li")) {
        if (++n > 2500) break;
        for (const r of backgroundRows(el)) add(r);
      }
    });

    scanMetaAndIslands(add);
    for (const fu of net.files) {
      if (replaced.has(fu)) continue;
      const cat = classify(fu);
      add({ kind: cat === "video" || cat === "audio" || cat === "gif" ? cat : cat === "image" ? "image" : "file", category: cat, url: fu, width: null, height: null, alt: null, protected: null, streams: [], source: "resource-timing" });
    }

    const t = target ? abs(target) : null;
    if (t && !t.startsWith("blob:") && !seen.has(t)) add({ kind: classify(t), category: classify(t), url: t, protected: null, streams: [], source: "target" });

    const rank = (r) => {
      if (t && (r.url === t || (t.startsWith("blob:") && r.blob))) return 1e12;
      if (r.noise) return -1e9;
      const boost = r.category === "video" ? 5e8 : r.category === "model3d" ? 4.5e8 : r.category === "document" ? 4e8 : r.category === "audio" ? 3.5e8 : r.category === "dataset" ? 3e8 : r.category === "image" ? 1e8 : 1e6;
      return boost + (Number(r.width) || 0) * (Number(r.height) || 0);
    };
    rows.sort((a, b) => rank(b) - rank(a));
    const countsByCategory = {};
    for (const r of rows) if (!r.noise) countsByCategory[r.category] = (countsByCategory[r.category] || 0) + 1;
    const noiseCount = rows.filter((r) => r.noise).length;
    return { page: location.href, host: location.hostname.replace(/^www\./, ""), title: document.title, items: rows.slice(0, MAX), countsByCategory, noiseCount, streams: net.streams, at: new Date().toISOString() };
  }

  async function scrollAndScan(steps = 10) {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const startY = window.scrollY || 0;
    const total = Math.max(2, Math.min(24, Number(steps) || 10));
    const merged = new Map();
    const ingest = (res) => {
      for (const it of (res && res.items) || []) {
        const key = it.url || (it.streams && it.streams[0] && it.streams[0].url) || it.poster;
        if (!key) continue;
        if (!merged.has(key) || ((it.width || 0) * (it.height || 0) > (merged.get(key).width || 0) * (merged.get(key).height || 0))) merged.set(key, it);
      }
    };
    let latest = scan(null);
    ingest(latest);
    for (let i = 0; i < total; i++) {
      const dy = Math.max(480, Math.round(window.innerHeight * 0.9));
      const before = window.scrollY;
      window.scrollBy(0, dy);
      window.dispatchEvent(new Event("scroll"));
      await sleep(420);
      latest = scan(null);
      ingest(latest);
      if (Math.abs(window.scrollY - before) < 12 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24) break;
    }
    window.scrollTo(0, startY);
    const items = [...merged.values()].slice(0, MAX);
    const countsByCategory = {};
    for (const r of items) if (!r.noise) countsByCategory[r.category] = (countsByCategory[r.category] || 0) + 1;
    const noiseCount = items.filter((r) => r.noise).length;
    return { ...latest, items, countsByCategory, noiseCount, scrolledSteps: total };
  }

  return Object.freeze({ scan, scrollAndScan });
})();
