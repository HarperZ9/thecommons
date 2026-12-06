// The save page: shows what the page loaded (from media-bg.js), and on the user's click asks the
// browser for access to the hosts those files come from, fetches them (media-fetch.js), hashes each
// one and keeps it in a case or a moodboard (media-store.js). A case save also joins the case list
// (case-inbox.js) and, when ticked, asks the Internet Archive to keep a copy of the address.
(async () => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { el } = PBPages;
  const id = decodeURIComponent(location.hash.slice(1));
  const job = id ? await chrome.runtime.sendMessage({ type: "pb-save-get", id }).catch(() => null) : null;
  const status = (t) => { $("status").textContent = t; };
  let pending = null;
  await PBSettings.ready;
  const protectedMode = PBSettings.get().protection;
  if (protectedMode) { $("archive").checked = false; $("archive").disabled = true; $("protection-note").hidden = false; }

  if (!job) { $("from").textContent = "Nothing to save here. Use \"Save to CMMNS\" on a picture or video, or \"Save media from this page\" in the toolbar menu."; $("save").disabled = true; $("download-all-study").disabled = true; return; }
  const CAT_LABELS = { all: "All", image: "Images", video: "Video", audio: "Audio", document: "Papers/Docs", model3d: "3D/HDRI", dataset: "Datasets", gif: "GIFs" };
  let activeCat = "all";
  const visibleItems = () => {
    const hideNoise = $("hide-noise").checked;
    return job.items.map((item, i) => ({ item, i })).filter(({ item }) => (!hideNoise || !item.noise) && (activeCat === "all" || (item.category || item.kind) === activeCat));
  };
  function renderFilters() {
    const hideNoise = $("hide-noise").checked;
    const pool = job.items.filter((it) => !hideNoise || !it.noise);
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
    const empty = !list.length;
    $("save").disabled = empty;
    $("download-all-study").disabled = empty || protectedMode;
    if (empty) status("No matching media items for this filter. Uncheck Hide tiny icons or pick All.");
    else status("");
  }
  $("hide-noise").addEventListener("change", () => renderGrid(true));
  $("select-all").addEventListener("click", () => { for (const b of document.querySelectorAll("#found input[type=checkbox]:not(:disabled)")) b.checked = true; });
  $("select-none").addEventListener("click", () => { for (const b of document.querySelectorAll("#found input[type=checkbox]")) b.checked = false; });
  renderGrid(true);

  async function downloadAllToStudy() {
    const items = chosen();
    if (!items.length) { status("Tick at least one item."); return; }
    $("download-all-study").disabled = true;
    const site = (job.host || (PB.classifySite ? PB.classifySite(job.page) : "generic")).replace(/[^a-z0-9.-]/gi, "_");
    const slug = String(job.title || site).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "page";
    const lib = `${site}-${slug}`;
    let ok = 0, fail = 0;
    const manifest = [];
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const url = it.url || (it.streams && it.streams[0] && it.streams[0].url);
      if (!url || !/^https?:/i.test(url)) { fail++; continue; }
      const cat = it.category || it.kind || "image";
      const sub = PB.subfolderForKind ? PB.subfolderForKind(cat === "document" ? "whitepaper" : cat) : cat;
      const extMatch = /\.([a-z0-9]{2,5})(?:$|[?#])/i.exec(url);
      const ext = extMatch ? extMatch[1].toLowerCase() : (cat === "video" ? "mp4" : cat === "audio" ? "wav" : cat === "document" ? "pdf" : "png");
      const filename = `${slug}-${String(idx + 1).padStart(3, "0")}.${ext}`;
      status(`Downloading ${idx + 1} of ${items.length} (${cat}) to Study folder...`);
      const r = await chrome.runtime.sendMessage({ type: "pb-qs-download", url, filename, site, study: true, library: lib, subfolder: sub, fixExt: true, noSaveAs: true }).catch((e) => ({ error: e.message }));
      if (r && !r.error) {
        ok++;
        manifest.push({ index: idx + 1, category: cat, subfolder: sub, url, file: r.filename || filename, width: it.width || null, height: it.height || null, alt: it.alt || null, source: it.source || "scan" });
        $("results").append(PBSaveUi.result(`Downloaded to Study/${lib}/${sub}: ${r.filename || filename}`, null));
      } else {
        fail++;
        $("results").append(PBSaveUi.result(`Skipped (${(r && r.error) || "download failed"}): ${url.slice(0, 100)}`, null));
      }
    }
    const digest = {
      schema: "cmmns-arbitrary-site-study/1",
      page: job.page,
      host: site,
      title: job.title,
      captured_utc: new Date().toISOString(),
      downloaded: ok,
      failed: fail,
      counts_by_category: job.countsByCategory || {},
      filtered_noise: job.noiseCount || 0,
      items: manifest,
      workflow_hints: ["distill_media", "research_verify"],
      deconstruct_ready: true,
    };
    const enc = (s) => [...new TextEncoder().encode(s)];
    await chrome.runtime.sendMessage({ type: "pb-qs-bytes", bytes: enc(JSON.stringify(digest, null, 2) + "\n"), mime: "application/json", filename: `${slug}_study_digest.json`, site, study: true, library: lib, overwrite: true, noSaveAs: true }).catch(() => {});
    const md = `---\nformat: "daylight.sidecar/1"\nsite: ${JSON.stringify(site)}\npage: ${JSON.stringify(job.page)}\ntitle: ${JSON.stringify(job.title || site)}\nmedia_saved: ${ok}\nworkflow_hints: ["distill_media","research_verify"]\ndeconstruct_ready: true\n---\n\n# ${job.title || site}\n\n- Source: ${job.page}\n- Files downloaded to Study: ${ok} (${fail} skipped)\n\n${manifest.map((m) => `- [${m.category}] ${m.subfolder}/${m.file} (${m.url})`).join("\n")}\n`;
    await chrome.runtime.sendMessage({ type: "pb-qs-bytes", bytes: enc(md), mime: "text/markdown", filename: `${slug}_study.md`, site, study: true, library: lib, overwrite: true, noSaveAs: true }).catch(() => {});
    status(`Done: ${ok} files saved to Study/${lib}/ with study digest and sidecar.`);
    $("download-all-study").disabled = false;
  }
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

  const chosen = () => [...document.querySelectorAll("#found input[type=checkbox]:checked")].map((b) => job.items[Number(b.dataset.i)]);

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
    // Source-protection mode asks for no host access: nothing will be fetched (media-fetch.js).
    const origins = protectedMode ? [] : [...new Set(items.flatMap(PBMediaFetch.firstOrigins))];
    if (where() === "case" && $("archive").checked && !protectedMode) origins.push("https://web.archive.org/*");
    // Firefox 140 and later ask for "browsing activity" themselves when an address goes to the Internet
    // Archive; other browsers throw on that key, and only the hosts are asked for.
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
