// The Download All & Save workbench: displays every categorized asset from media-scan.js, supports
// auto-scroll deep re-scanning of the source tab, minimum resolution & URL filtering, duplicate
// skipping, Pause/Stop bulk downloads to categorized Study folders with Harrington tri-channel
// digests + manifest JSONL, and browser case/moodboard archival with Internet Archive opt-in.
(async () => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { el } = PBPages;
  const SAVED_URL_KEY = "pb.save.downloadedUrls.v1";
  const id = decodeURIComponent(location.hash.slice(1));
  let job = id ? await chrome.runtime.sendMessage({ type: "pb-save-get", id }).catch(() => null) : null;
  const status = (t) => { $("status").textContent = t; };
  let pending = null;
  let dlRunning = false, dlPaused = false, dlStopped = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  await PBSettings.ready;
  const protectedMode = PBSettings.get().protection;
  if (protectedMode) { $("archive").checked = false; $("archive").disabled = true; $("protection-note").hidden = false; }

  if (!job) {
    $("from").textContent = "Nothing to save here. Click \"Download All Media & Study This Page\" in the toolbar menu, or right-click any page.";
    $("save").disabled = true;
    $("download-all-study").disabled = true;
    $("download-all-top").disabled = true;
    $("rescan-scroll").disabled = true;
    $("export-manifest").disabled = true;
    return;
  }

  const CAT_LABELS = { all: "All", image: "Images", video: "Video", audio: "Audio", document: "Papers/Docs", model3d: "3D/HDRI", dataset: "Datasets", gif: "GIFs" };
  let activeCat = "all";

  function visibleItems() {
    const hideNoise = $("hide-noise").checked;
    const minSide = Number($("min-size").value) || 0;
    const q = ($("search-filter").value || "").trim().toLowerCase();
    return (job.items || []).map((item, i) => ({ item, i })).filter(({ item }) => {
      if (hideNoise && item.noise) return false;
      const cat = item.category || item.kind || "image";
      if (activeCat !== "all" && cat !== activeCat) return false;
      if (minSide > 0 && (cat === "image" || cat === "gif")) {
        const w = Number(item.width) || 0, h = Number(item.height) || 0;
        if (w > 0 && h > 0 && Math.max(w, h) < minSide) return false;
      }
      if (q) {
        const hay = `${item.url || ""} ${item.alt || ""} ${item.source || ""} ${cat}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  const chosen = () => [...document.querySelectorAll("#found input[type=checkbox]:checked")].map((b) => job.items[Number(b.dataset.i)]).filter(Boolean);

  function updateDownloadButtons() {
    const n = chosen().length;
    const dest = $("route-study").checked ? "Study Folder" : "Downloads";
    $("download-all-top").textContent = n ? `Download All Selected to ${dest} (${n})` : `Download All Selected to ${dest}`;
    $("download-all-study").textContent = n ? `Download ${n} Selected to ${dest}` : `Download Selected to ${dest}`;
    const off = !n || protectedMode || dlRunning;
    $("download-all-top").disabled = off;
    $("download-all-study").disabled = off;
    $("export-manifest").disabled = !n;
  }

  function renderFilters() {
    const hideNoise = $("hide-noise").checked;
    const pool = (job.items || []).filter((it) => !hideNoise || !it.noise);
    const counts = { all: pool.length };
    for (const it of pool) { const c = it.category || it.kind || "image"; counts[c] = (counts[c] || 0) + 1; }
    $("cat-filters").replaceChildren(...Object.keys(CAT_LABELS).filter((k) => k === "all" || counts[k]).map((k) => {
      const b = el("button", { type: "button", class: "tag" + (activeCat === k ? " on" : "") }, `${CAT_LABELS[k]} (${counts[k] || 0})`);
      b.addEventListener("click", () => { activeCat = k; renderGrid(true); });
      return b;
    }));
  }

  function renderGrid(autoSelect = false) {
    renderFilters();
    const list = visibleItems();
    $("from").textContent = job.error || `From ${job.title || "this page"} (${job.page || "unknown address"}). Showing ${list.length} of ${job.items.length} items (${job.noiseCount || 0} UI icons/trackers filtered).`;
    $("found").replaceChildren(...list.map(({ item, i }) => PBSaveUi.card(item, i, autoSelect || (job.target ? i === 0 : !item.noise))));
    for (const cb of document.querySelectorAll("#found input[type=checkbox]")) cb.addEventListener("change", updateDownloadButtons);
    const empty = !list.length;
    $("save").disabled = empty;
    updateDownloadButtons();
    if (empty) status("No matching media items for this filter. Lower Min size, clear search, or uncheck Hide tiny icons.");
    else if (!dlRunning) status("");
  }

  $("hide-noise").addEventListener("change", () => renderGrid(true));
  $("min-size").addEventListener("change", () => renderGrid(true));
  $("search-filter").addEventListener("input", () => renderGrid(true));
  $("route-study").addEventListener("change", updateDownloadButtons);
  $("select-all").addEventListener("click", () => { for (const b of document.querySelectorAll("#found input[type=checkbox]:not(:disabled)")) b.checked = true; updateDownloadButtons(); });
  $("select-none").addEventListener("click", () => { for (const b of document.querySelectorAll("#found input[type=checkbox]")) b.checked = false; updateDownloadButtons(); });
  $("rescan-scroll").disabled = job.tabId == null;
  renderGrid(true);

  // Auto-scroll the source tab to hydrate lazy images, infinite galleries, and JSON islands, then merge.
  $("rescan-scroll").addEventListener("click", async () => {
    if (job.tabId == null) return;
    $("rescan-scroll").disabled = true;
    status("Auto-scrolling source page to uncover lazy images, galleries, videos, and downloads...");
    const res = await chrome.runtime.sendMessage({ type: "pb-media-rescan-scroll", tabId: job.tabId, steps: 12 }).catch((e) => ({ error: e.message }));
    if (res && res.ok && res.scan) {
      const merged = new Map();
      for (const it of [...(job.items || []), ...(res.scan.items || [])]) {
        const key = it.url || (it.streams && it.streams[0] && it.streams[0].url) || it.poster;
        if (!key) continue;
        if (!merged.has(key)) merged.set(key, it);
      }
      const prevLen = (job.items || []).length;
      job = { ...job, ...res.scan, items: [...merged.values()] };
      renderGrid(true);
      status(`Deep re-scan complete: ${job.items.length} total items found (${Math.max(0, job.items.length - prevLen)} new).`);
    } else {
      status(`Deep re-scan could not reach the source tab (${(res && res.error) || "tab closed"}).`);
    }
    $("rescan-scroll").disabled = false;
  });

  async function loadDownloadedUrls() {
    try {
      const g = await chrome.storage.local.get(SAVED_URL_KEY);
      return new Set(Array.isArray(g[SAVED_URL_KEY]) ? g[SAVED_URL_KEY] : []);
    } catch { return new Set(); }
  }
  async function saveDownloadedUrls(set) {
    try { await chrome.storage.local.set({ [SAVED_URL_KEY]: [...set].slice(-25000) }); } catch { /* ignore */ }
  }

  function siteSlugInfo() {
    const site = (job.host || (PB.classifySite ? PB.classifySite(job.page) : "generic")).replace(/[^a-z0-9.-]/gi, "_");
    const slug = String(job.title || site).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "page";
    return { site, slug, lib: `${site}-${slug}` };
  }

  $("export-manifest").addEventListener("click", async () => {
    const items = chosen();
    if (!items.length) { status("Tick at least one item."); return; }
    const { site, lib } = siteSlugInfo();
    const toStudy = $("route-study").checked;
    const lines = items.map((it, idx) => JSON.stringify({
      format: "cmmns.site-media/1", index: idx + 1, page: job.page, host: site, title: job.title,
      category: it.category || it.kind || "image", url: it.url || (it.streams && it.streams[0] && it.streams[0].url),
      width: it.width || null, height: it.height || null, alt: it.alt || null, source: it.source || "scan",
    })).join("\n") + "\n";
    const mName = PB.manifestFilename ? PB.manifestFilename(Date.now() % 9999) : `manifest-${Date.now()}.jsonl`;
    const enc = (s) => [...new TextEncoder().encode(s)];
    const r = await chrome.runtime.sendMessage({ type: "pb-qs-bytes", bytes: enc(lines), mime: "application/x-ndjson", filename: mName, site, study: toStudy, library: lib, overwrite: false, noSaveAs: true }).catch((e) => ({ error: e.message }));
    status(r && !r.error ? `Exported ${items.length} entries to ${r.filename || mName}.` : `Manifest export failed: ${(r && r.error) || "unknown error"}`);
  });

  $("dl-pause").addEventListener("click", () => { dlPaused = !dlPaused; $("dl-pause").textContent = dlPaused ? "Resume" : "Pause"; });
  $("dl-stop").addEventListener("click", () => { dlStopped = true; });

  async function downloadAllToStudy() {
    const items = chosen();
    if (!items.length) { status("Tick at least one item."); return; }
    dlRunning = true; dlPaused = false; dlStopped = false;
    $("dl-pause").hidden = false; $("dl-pause").textContent = "Pause";
    $("dl-stop").hidden = false;
    $("dl-progress-wrap").hidden = false;
    $("dl-progress").style.width = "2%";
    updateDownloadButtons();

    const { site, slug, lib } = siteSlugInfo();
    const toStudy = $("route-study").checked;
    const skipDups = $("skip-dups").checked;
    const known = skipDups ? await loadDownloadedUrls() : new Set();

    let ok = 0, skipped = 0, fail = 0;
    const manifest = [];
    for (let idx = 0; idx < items.length; idx++) {
      if (dlStopped) break;
      while (dlPaused && !dlStopped) await sleep(300);
      if (dlStopped) break;
      const it = items[idx];
      const url = it.url || (it.streams && it.streams[0] && it.streams[0].url);
      if (!url || !/^https?:/i.test(url)) { fail++; continue; }
      if (skipDups && known.has(url)) {
        skipped++;
        $("dl-progress").style.width = `${Math.round(((idx + 1) / items.length) * 100)}%`;
        status(`Skipping duplicate ${idx + 1} of ${items.length}... (${ok} saved, ${skipped} skipped)`);
        continue;
      }
      const cat = it.category || it.kind || "image";
      const sub = PB.subfolderForKind ? PB.subfolderForKind(cat === "document" ? "whitepaper" : cat) : cat;
      const extMatch = /\.([a-z0-9]{2,5})(?:$|[?#])/i.exec(url);
      const ext = extMatch ? extMatch[1].toLowerCase() : (cat === "video" ? "mp4" : cat === "audio" ? "wav" : cat === "document" ? "pdf" : "png");
      const filename = `${slug}-${String(idx + 1).padStart(3, "0")}.${ext}`;
      status(`Downloading ${idx + 1} of ${items.length} (${cat})... (${ok} saved, ${skipped} skipped)`);
      const r = await chrome.runtime.sendMessage({ type: "pb-qs-download", url, filename, site, study: toStudy, library: lib, subfolder: sub, fixExt: true, noSaveAs: true }).catch((e) => ({ error: e.message }));
      if (r && !r.error) {
        ok++;
        known.add(url);
        manifest.push({ index: idx + 1, category: cat, subfolder: sub, url, file: r.filename || filename, width: it.width || null, height: it.height || null, alt: it.alt || null, source: it.source || "scan" });
        $("results").append(PBSaveUi.result(`Downloaded to ${toStudy ? "Study/" : ""}${lib}/${sub}: ${r.filename || filename}`, null));
      } else {
        fail++;
        $("results").append(PBSaveUi.result(`Skipped (${(r && r.error) || "download failed"}): ${url.slice(0, 100)}`, null));
      }
      $("dl-progress").style.width = `${Math.round(((idx + 1) / items.length) * 100)}%`;
    }
    if (skipDups) await saveDownloadedUrls(known);

    const digest = {
      schema: "cmmns-arbitrary-site-study/1",
      page: job.page,
      host: site,
      title: job.title,
      captured_utc: new Date().toISOString(),
      downloaded: ok,
      skipped_duplicates: skipped,
      failed: fail,
      counts_by_category: job.countsByCategory || {},
      filtered_noise: job.noiseCount || 0,
      items: manifest,
      harrington_tri_channel: {
        schema: "harrington-tri-channel/1",
        channel_1_zone_spec: {
          modality: "arbitrary_site_media_bundle",
          host: site,
          counts: job.countsByCategory || {},
          negative_invariants: ["no_tracker_pixels", "no_tiny_ui_gif_chrome", "no_duplicate_lower_res_stems"],
        },
        channel_2_ground_truth_anchor: { page_url: job.page, item_count: manifest.length },
        channel_3_executable_sketch_ready: true,
      },
      workflow_hints: ["distill_media", "research_verify"],
      deconstruct_ready: true,
    };
    const enc = (s) => [...new TextEncoder().encode(s)];
    await chrome.runtime.sendMessage({ type: "pb-qs-bytes", bytes: enc(JSON.stringify(digest, null, 2) + "\n"), mime: "application/json", filename: `${slug}_study_digest.json`, site, study: toStudy, library: lib, overwrite: true, noSaveAs: true }).catch(() => {});
    const manifestJsonl = manifest.map((m) => JSON.stringify({ format: "cmmns.site-media/1", page: job.page, host: site, ...m })).join("\n") + (manifest.length ? "\n" : "");
    const mName = PB.manifestFilename ? PB.manifestFilename(Date.now() % 9999) : `manifest-${Date.now()}.jsonl`;
    await chrome.runtime.sendMessage({ type: "pb-qs-bytes", bytes: enc(manifestJsonl), mime: "application/x-ndjson", filename: mName, site, study: toStudy, library: lib, overwrite: false, noSaveAs: true }).catch(() => {});
    const md = `---\nformat: "daylight.sidecar/1"\nsite: ${JSON.stringify(site)}\npage: ${JSON.stringify(job.page)}\ntitle: ${JSON.stringify(job.title || site)}\nmedia_saved: ${ok}\nduplicates_skipped: ${skipped}\nworkflow_hints: ["distill_media","research_verify"]\ndeconstruct_ready: true\n---\n\n# ${job.title || site}\n\n- Source: ${job.page}\n- Files downloaded: ${ok} (${skipped} duplicates skipped, ${fail} failed)\n\n${manifest.map((m) => `- [${m.category}] ${m.subfolder}/${m.file} (${m.url})`).join("\n")}\n`;
    await chrome.runtime.sendMessage({ type: "pb-qs-bytes", bytes: enc(md), mime: "text/markdown", filename: `${slug}_study.md`, site, study: toStudy, library: lib, overwrite: true, noSaveAs: true }).catch(() => {});

    dlRunning = false;
    $("dl-pause").hidden = true;
    $("dl-stop").hidden = true;
    status(dlStopped
      ? `Stopped: ${ok} files saved, ${skipped} duplicates skipped, ${fail} failed.`
      : `Done: ${ok} files saved to ${toStudy ? "Study/" : ""}${lib}/ (${skipped} duplicates skipped) with manifest and study digest.`);
    updateDownloadButtons();
  }

  $("download-all-top").addEventListener("click", () => { downloadAllToStudy().catch((e) => status(e.message)); });
  $("download-all-study").addEventListener("click", () => { downloadAllToStudy().catch((e) => status(e.message)); });

  // Moodboards for the picker.
  async function fillBoards(select) {
    const boards = await PBMediaStore.boards();
    $("board").replaceChildren(...boards.map((b) => el("option", { value: b.id }, b.name)));
    if (select) $("board").value = select;
    if (!boards.length) $("board").append(el("option", { value: "" }, "No moodboards yet: name one below"));
  }
  await fillBoards();
  const where = () => document.querySelector("input[name=where]:checked").value;
  for (const r of document.querySelectorAll("input[name=where]")) r.addEventListener("change", () => { $("case-opts").hidden = where() !== "case"; $("board-opts").hidden = where() !== "moodboard"; });

  async function collection() {
    if (where() === "case") return { type: "case", id: "case" };
    const name = $("board-new").value.trim();
    if (name) { const b = await PBMediaStore.newBoard(name); await fillBoards(b.id); $("board-new").value = ""; return { type: "moodboard", id: b.id }; }
    if (!$("board").value) throw new Error("Pick a moodboard or name a new one.");
    return { type: "moodboard", id: $("board").value };
  }

  async function archive(url) {
    const out = { requested: new Date().toISOString(), url: null, timestamp: null, error: null };
    try {
      const res = await fetch("https://web.archive.org/save/" + url, { signal: AbortSignal.timeout(90000) });
      const m = /\/web\/(\d{14})\/(.+)$/.exec(res.headers.get("content-location") || res.url || "");
      if (m) Object.assign(out, { url: `https://web.archive.org/web/${m[1]}/${m[2]}`, timestamp: m[1] }); else out.error = `HTTP ${res.status}, no snapshot address in the answer`;
    } catch (e) { out.error = `${e.name}: ${e.message}`; }
    return out;
  }

  async function keep(item, part, got, where, opts) {
    const sha256 = await PB.mediaSha256(part.bytes);
    const src = { bytes: part.bytes.length, mime: part.mime, url: item.url || (got.stream && got.stream.manifest), page: job.page, pageTitle: job.title, alt: item.alt,
      stream: got.stream ? { ...got.stream, role: part.role, segments: part.segments } : null };
    let rec = PB.savedRecord(src, { sha256, collection: where, tags: opts.tags, note: opts.note });
    await PBMediaStore.put(rec, new Blob([part.bytes], { type: part.mime }));
    if (where.type === "case") {
      const target = item.url && /^https?:/.test(item.url) ? item.url : job.page;
      if (opts.archive && target) { rec = { ...rec, archive: await archive(target) }; await PBMediaStore.update(rec); }
      await PBCaseInbox.addRow(PB.caseInboxRow(rec));
    }
    return rec;
  }

  async function saveOne(item, where, opts) {
    try {
      const got = await PBMediaFetch.fetchItem(item, { maxHeight: Number($("quality").value), onProgress: (d, n) => status(`Fetching segment ${d} of ${n}.`) });
      for (const part of got.parts) {
        const rec = await keep(item, part, got, where, opts);
        const live = got.stream && got.stream.live ? " This is a live stream: the file holds what it listed when saved." : "";
        const arch = rec.archive ? (rec.archive.url ? ` Archived at ${rec.archive.url}.` : ` The Internet Archive did not keep a copy: ${rec.archive.error}.`) : "";
        $("results").append(PBSaveUi.result(`Saved ${PBSaveUi.KIND[rec.kind] || "file"}${got.parts.length > 1 ? ` (${part.role} track)` : ""}, ${PB.sizeText(rec.bytes)}.${live}${arch}`, rec));
      }
    } catch (e) {
      if (e instanceof PBMediaFetch.NeedsAccess) { pending = { items: [item], where, opts, origins: e.origins }; $("more").hidden = false; $("more").textContent = `Allow ${e.origins.map((o) => o.replace(/^https?:\/\/|\/\*$/g, "")).join(", ")} and continue`; return; }
      const prot = e instanceof PBMediaFetch.Protected;
      $("results").append(PBSaveUi.result(prot ? `Not saved. ${e.reason} ${PB.PROTECTED_LINE}` : `Not saved: ${e.message}`, null, prot ? "v-drift" : ""));
      if (!prot) console.warn("[cmmns] save failed", item.url, e);
    }
  }

  async function run(items, where, opts) {
    $("save").disabled = true;
    for (const item of items) await saveOne(item, where, opts);
    status(pending ? "One more host needs your permission." : "Done.");
    $("save").disabled = false;
  }

  // The permission request runs first in the click, as browsers require.
  $("save").addEventListener("click", () => {
    const items = chosen();
    if (!items.length) { status("Tick at least one item."); return; }
    const origins = protectedMode ? [] : [...new Set(items.flatMap(PBMediaFetch.firstOrigins))];
    if (where() === "case" && $("archive").checked && !protectedMode) origins.push("https://web.archive.org/*");
    const archive = where() === "case" && $("archive").checked && !protectedMode;
    let asked;
    if (!origins.length) asked = Promise.resolve(true);
    else { try { asked = chrome.permissions.request(archive ? { origins, data_collection: ["browsingActivity"] } : { origins }); } catch { asked = chrome.permissions.request({ origins }); } }
    asked.then(async (ok) => {
      if (!ok) { status("Access was not given, so nothing was saved."); return; }
      const opts = { tags: $("tags").value, note: $("note").value, archive };
      run(items, await collection(), opts);
    }).catch((e) => status(e.message));
  });
  $("more").addEventListener("click", () => {
    if (!pending) return;
    const p = pending; pending = null; $("more").hidden = true;
    chrome.permissions.request({ origins: p.origins }).then((ok) => (ok ? run(p.items, p.where, p.opts) : status("Access was not given for the segments."))).catch((e) => status(e.message));
  });
})().catch((e) => console.error("[cmmns] save page failed", e));
