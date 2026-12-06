// Wave 5 verification tests: Discord UI/channel capture, X Bookmarks & hybrid scroll fallback,
// arbitrary-site noise filtering/categorization/dedup, and deep multi-modal digestion in auto-study-hook.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { likesRoute, xCollectionRoute, BOOKMARKS_SOURCE } from "../src/core/likes.js";
import { classifySite, classifyMediaKind, subfolderForKind } from "../src/core/download-route.js";
import { filterAndCategorizeMedia, isNoiseMedia, categorizeArbitraryMedia } from "../src/core/media-filter.js";
import { processBundle, verifyStudyReceipt } from "../pipeline/auto-study-hook.mjs";

const root = join(import.meta.dirname, "..");

test("X xCollectionRoute recognizes both Likes and Bookmarks while likesRoute stays backward-compatible", () => {
  assert.equal(BOOKMARKS_SOURCE, "x-bookmarks");
  assert.deepEqual(likesRoute("https://x.com/i/history/likes"), { site: "x", kind: "likes", user: null });
  assert.equal(likesRoute("https://x.com/i/bookmarks"), null);
  assert.deepEqual(xCollectionRoute("https://x.com/i/history/likes"), { site: "x", kind: "likes", user: null });
  assert.deepEqual(xCollectionRoute("https://x.com/i/bookmarks"), { site: "x", kind: "bookmarks", user: null, folderId: null });
  assert.deepEqual(xCollectionRoute("https://x.com/i/bookmarks/1847291048"), { site: "x", kind: "bookmarks", user: null, folderId: "1847291048" });
  assert.equal(xCollectionRoute("https://x.com/home"), null);
});

test("Discord is wired into manifest, platforms, download-route, and discord-ui", () => {
  const manifest = JSON.parse(readFileSync(join(root, "src/ext/manifest.json"), "utf8"));
  assert.ok(manifest.host_permissions.includes("https://discord.com/*"));
  const mainCs = manifest.content_scripts.find((c) => c.js.includes("discord-ui.js"));
  assert.ok(mainCs && mainCs.matches.includes("https://discord.com/*"));
  assert.equal(classifySite("https://cdn.discordapp.com/attachments/123/456/scene.glb"), "discord");
  assert.equal(classifyMediaKind({ url: "https://cdn.discordapp.com/attachments/123/456/scene.glb" }), "model3d");
  assert.equal(subfolderForKind("model3d"), "models");
});

test("arbitrary-site filter drops tiny UI GIFs/trackers, upgrades duplicates to max-res, and categorizes all modalities", () => {
  const raw = [
    { kind: "gif", url: "https://site.example/assets/loading-spinner.gif", width: 32, height: 32 },
    { kind: "gif", url: "https://site.example/images/pixel.gif", width: 1, height: 1 },
    { kind: "image", url: "https://site.example/art/study-300x200.png", width: 300, height: 200 },
    { kind: "image", url: "https://site.example/art/study.png", width: 2048, height: 1536 },
    { kind: "video", url: "https://site.example/media/lighting_breakdown.mp4", width: 1920, height: 1080 },
    { kind: "file", url: "https://site.example/meshes/helmet.glb" },
    { kind: "file", url: "https://site.example/papers/reconstruct_2026.pdf" },
    { kind: "audio", url: "https://site.example/audio/foley_wood.flac" },
  ];
  assert.equal(isNoiseMedia(raw[0]).noise, true);
  assert.equal(isNoiseMedia(raw[1]).noise, true);
  assert.equal(categorizeArbitraryMedia(raw[5]), "model3d");
  assert.equal(categorizeArbitraryMedia(raw[6]), "document");

  const { kept, filteredNoise, countsByCategory } = filterAndCategorizeMedia(raw);
  assert.equal(filteredNoise.length, 2, "tiny spinner and pixel GIF filtered out");
  assert.equal(kept.length, 5, "deduplicated high-res image + video + glb + pdf + flac kept");
  assert.equal(countsByCategory.image, 1);
  assert.equal(countsByCategory.video, 1);
  assert.equal(countsByCategory.model3d, 1);
  assert.equal(countsByCategory.document, 1);
  assert.equal(countsByCategory.audio, 1);
  const keptImg = kept.find((x) => x.category === "image");
  assert.equal(keptImg.url, "https://site.example/art/study.png", "keeps highest-resolution stem");
});

test("auto-study-hook emits deep multi-modal digestion, Harrington tri-channel, and bottleneck counters", () => {
  const dir = mkdtempSync(join(tmpdir(), "cmmns-deep-study-"));
  try {
    writeFileSync(join(dir, "lighting_study.md"), [
      "# Komorebi Negative Space & Fresnel Exposure Study",
      "Claim: Tri-channel reconstruction reduces text alone drift by 3.9x across negative space and shadow symmetry.",
      "Observation: Naive self-distillation washes out corrective tokens and trajectory-as-a-prompt causes context rot.",
      "Equation: $R_s = ((n_1 \\cos\\theta_i - n_2 \\cos\\theta_t)/(n_1 \\cos\\theta_i + n_2 \\cos\\theta_t))^2$",
      "Reference: arXiv:2612.01234 https://github.com/HarperZ9/buildlang",
    ].join("\n"), "utf8");
    const res = processBundle(dir, { title: "Deep Visual & Model Study", sourceUrl: "https://example.org/study" });
    assert.equal(res.ok, true);
    assert.equal(verifyStudyReceipt(res.study).ok, true);
    const dd = res.study.deep_digestion;
    assert.equal(dd.schema, "cmmns-deep-digestion/1");
    assert.ok(dd.active_study_axes.includes("negative_space_and_composition"));
    assert.ok(dd.active_study_axes.includes("light_shadow_and_exposure"));
    assert.ok(dd.active_study_axes.includes("material_and_optics"));
    assert.ok(dd.bottlenecks_and_surpass_vectors.some((b) => b.id === "plato_cave_text_only"));
    assert.ok(dd.bottlenecks_and_surpass_vectors.some((b) => b.id === "context_rot_trajectory"));
    assert.equal(dd.harrington_tri_channel.schema, "harrington-tri-channel/1");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
