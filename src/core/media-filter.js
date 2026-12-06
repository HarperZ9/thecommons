// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// Deterministic arbitrary-site media noise filter, resolution deduplicator, category classifier,
// and deep digestion pre-scorer. Pure ES module (zero DOM, zero I/O). Keeps high-resolution
// website media (images, videos, audio, PDFs, 3D meshes/HDRIs, datasets) while filtering out
// tracking pixels, UI icons, favicons, and tiny spinner GIFs by default.

const TRACKER_RE = /(?:^|[/?._-])(pixel|beacon|spacer|blank|transparent|1x1|clear|tracking|telemetry|analytics|doubleclick|googlesyndication|adservice|favicon|apple-touch-icon|spinner|loader|loading|throbber|emoji|twemoji|badge-icon|role-icon)(?:$|[/?._-])/i;
const DOC_RE = /\.(pdf|epub|tex|bib|docx|rtf)(?:$|[?#])/i;
const MODEL3D_RE = /\.(glb|gltf|obj|stl|fbx|usdz|ply|bvh|dae|hdr|exr)(?:$|[?#])/i;
const DATASET_RE = /\.(csv|tsv|json|jsonl|parquet|zip|tar|gz|zst|wasm|bld)(?:$|[?#])/i;
const VIDEO_RE = /\.(mp4|m4v|webm|mov|mkv|ogv|m3u8|mpd)(?:$|[?#])/i;
const AUDIO_RE = /\.(wav|flac|mp3|m4a|ogg|oga|opus|aac|weba)(?:$|[?#])/i;
const GIF_RE = /\.gif(?:$|[?#])/i;
const IMAGE_RE = /\.(png|jpe?g|jfif|webp|avif|svg|bmp|tiff?|heic|heif|jxl)(?:$|[?#])/i;

export const ARBITRARY_CATEGORIES = Object.freeze([
  "image", "video", "audio", "document", "model3d", "dataset", "gif",
]);

export function categorizeArbitraryMedia(item = {}) {
  const url = String(item.url || (item.streams && item.streams[0] && item.streams[0].url) || "");
  const kind = String(item.kind || "").toLowerCase();
  if (kind === "document" || kind === "whitepaper" || DOC_RE.test(url)) return "document";
  if (kind === "model3d" || MODEL3D_RE.test(url)) return "model3d";
  if (kind === "dataset" || DATASET_RE.test(url)) return "dataset";
  if (kind === "video" || VIDEO_RE.test(url) || (item.streams && item.streams.length)) return "video";
  if (kind === "audio" || AUDIO_RE.test(url)) return "audio";
  if (kind === "gif" || GIF_RE.test(url)) return "gif";
  if (kind === "image" || IMAGE_RE.test(url)) return "image";
  return "image";
}

export function isNoiseMedia(item = {}, { minSide = 128 } = {}) {
  const url = String(item.url || "");
  if (!url && !(item.streams && item.streams.length)) return { noise: true, reason: "missing_url" };
  if (/^data:image\/(?:gif|svg\+xml);base64,/i.test(url) && url.length < 1024) {
    return { noise: true, reason: "inline_ui_placeholder" };
  }
  if (TRACKER_RE.test(url)) return { noise: true, reason: "tracker_or_ui_chrome" };
  const cat = categorizeArbitraryMedia(item);
  if (cat === "video" || cat === "audio" || cat === "document" || cat === "model3d" || cat === "dataset") {
    return { noise: false, reason: null };
  }
  const w = Number(item.width) || 0, h = Number(item.height) || 0;
  if (w > 0 && h > 0) {
    if (w <= 4 && h <= 4) return { noise: true, reason: "tracking_pixel" };
    if (cat === "gif" && Math.max(w, h) < minSide) return { noise: true, reason: "tiny_ui_gif" };
    if (Math.max(w, h) < minSide) return { noise: true, reason: "small_ui_icon" };
  }
  if (cat === "gif" && /(?:icon|emoji|smil|emot|avatar|button|badge|arrow|bullet)/i.test(url)) {
    return { noise: true, reason: "ui_gif_chrome" };
  }
  return { noise: false, reason: null };
}

// Normalizes an image URL stem by stripping resize query params and suffix dimensions (-300x200)
// so we keep the highest-resolution candidate instead of saving duplicate thumbnails.
export function canonicalMediaStem(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ""));
    const cleanPath = u.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.[a-z0-9]+$)/i, "").replace(/\/(?:thumb|thumbs|small|medium|preview)\//i, "/");
    return `${u.origin}${cleanPath}`.toLowerCase();
  } catch {
    return String(rawUrl || "").toLowerCase();
  }
}

function qualityScore(item) {
  const cat = categorizeArbitraryMedia(item);
  const w = Number(item.width) || 0, h = Number(item.height) || 0;
  const area = w * h;
  const catBoost = cat === "video" ? 5e7 : cat === "model3d" ? 4.5e7 : cat === "document" ? 4e7 : cat === "audio" ? 3.5e7 : cat === "dataset" ? 3e7 : cat === "image" ? 1e7 : 1e5;
  const srcBoost = /orig|full|large|max|2048|4096|raw|hd/i.test(String(item.url || "")) ? 2e6 : 0;
  return catBoost + area + srcBoost;
}

export function filterAndCategorizeMedia(items = [], { includeSmall = false, minSide = 128, categories = null, preserveOrder = false } = {}) {
  const byStem = new Map();
  const filteredNoise = [];
  const allowed = Array.isArray(categories) && categories.length ? new Set(categories) : null;

  for (const raw of items || []) {
    if (!raw) continue;
    const category = categorizeArbitraryMedia(raw);
    const check = isNoiseMedia(raw, { minSide });
    const enriched = { ...raw, category, noise: check.noise, noiseReason: check.reason, score: qualityScore(raw) };
    if (check.noise && !includeSmall) {
      filteredNoise.push(enriched);
      continue;
    }
    if (allowed && !allowed.has(category)) continue;
    const key = raw.url ? canonicalMediaStem(raw.url) : (raw.streams && raw.streams[0] && raw.streams[0].url) || raw.poster;
    if (!key) continue;
    const prev = byStem.get(key);
    if (!prev || enriched.score > prev.score) byStem.set(key, enriched);
  }

  const vals = [...byStem.values()];
  const kept = preserveOrder ? vals : vals.sort((a, b) => b.score - a.score);
  const countsByCategory = {};
  for (const c of ARBITRARY_CATEGORIES) countsByCategory[c] = 0;
  for (const it of kept) countsByCategory[it.category] = (countsByCategory[it.category] || 0) + 1;
  return { kept, filteredNoise, countsByCategory };
}
