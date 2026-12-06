#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// Official Discord Personal App (User-Installed integration_types [0, 1]) + Guild Bot +
// JSON-RPC 2.0 MCP Server (MCP 2025-11-25) inside HarperZ9/thecommons.
// Pure Node 22+ stdlib ESM (zero external dependencies). Uses strictly the official Discord
// Application & Bot OAuth2 REST API (Authorization: Bot <DISCORD_BOT_TOKEN>; NEVER self-bot
// user tokens), Ed25519-verified User-Installed interactions across any server/DM, explicit
// guild allowlist for bulk REST reads, rate-limit backoff, public-research policy gate,
// read-only Layer-0 artifact dissection via pipeline/auto-study-hook.mjs, local Chrome-extension
// Discord archive ingestion, and deterministic SHA-256 receipts.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { checkTargetOriginPolicy } from "../extension/workstation-bridge.js";
import {
  buildMcpDispatchPlan,
  buildRoutingManifest,
  canonicalJson,
  checkPublicResearchPolicy,
  dissectArtifactReadOnly,
  processBundle,
  sha256Hex,
  verifyStudyReceipt,
} from "../pipeline/auto-study-hook.mjs";
import { classifyMediaKind, subfolderForKind } from "../src/core/download-route.js";

export const DISCORD_API_BASE = "https://discord.com/api/v10";
export const DISCORD_RECEIPT_SCHEMA = "cmmns-discord-mcp-receipt/1";

// Official Discord integration_types: 0 = GUILD_INSTALL, 1 = USER_INSTALL (personal app on your account).
// Official Discord contexts: 0 = GUILD, 1 = BOT_DM, 2 = PRIVATE_CHANNEL (DMs and group DMs).
export const PERSONAL_INTEGRATION_TYPES = Object.freeze([0, 1]);
export const PERSONAL_CONTEXTS = Object.freeze([0, 1, 2]);

export const SLASH_COMMANDS = Object.freeze([
  {
    name: "cmmns-study",
    type: 1,
    description: "Decompose public research content into a receipted Study and MCP dispatch plan",
    integration_types: PERSONAL_INTEGRATION_TYPES,
    contexts: PERSONAL_CONTEXTS,
    options: [
      { name: "text", description: "Text, claims, equations, or URLs to study", type: 3, required: true },
      { name: "title", description: "Optional title for the Study bundle", type: 3, required: false },
    ],
  },
  {
    name: "cmmns-distill",
    type: 1,
    description: "Extract claims, citations, and equations with verified vs unverified bounds",
    integration_types: PERSONAL_INTEGRATION_TYPES,
    contexts: PERSONAL_CONTEXTS,
    options: [
      { name: "text", description: "Text or notes to distill", type: 3, required: true },
    ],
  },
  {
    name: "cmmns-verify",
    type: 1,
    description: "Verify a CMMNS Study or Discord MCP SHA-256 receipt fail-closed",
    integration_types: PERSONAL_INTEGRATION_TYPES,
    contexts: PERSONAL_CONTEXTS,
    options: [
      { name: "receipt_json", description: "JSON receipt payload to verify", type: 3, required: true },
    ],
  },
  {
    name: "cmmns-search",
    type: 1,
    description: "Search messages in an allowlisted Discord channel for terms or citations",
    integration_types: PERSONAL_INTEGRATION_TYPES,
    contexts: PERSONAL_CONTEXTS,
    options: [
      { name: "query", description: "Search term or arXiv/DOI/URL fragment", type: 3, required: true },
      { name: "limit", description: "Messages to inspect (1..100)", type: 4, required: false },
    ],
  },
  {
    name: "cmmns-archive",
    type: 1,
    description: "Bulk archive this channel or entire server via your opted-in local account relay or guild bot",
    integration_types: PERSONAL_INTEGRATION_TYPES,
    contexts: PERSONAL_CONTEXTS,
    options: [
      { name: "scope", description: "channel, server, or scan (default: server)", type: 3, required: false },
      { name: "max_pages", description: "Pages per channel (1..20)", type: 4, required: false },
    ],
  },
]);

// Right-click message context-menu commands (type 3): available in EVERY server, DM, and group DM
// once installed on your personal Discord account (User Install), with zero server admin rights needed.
export const MESSAGE_CONTEXT_COMMANDS = Object.freeze([
  {
    name: "CMMNS Save & Study",
    type: 3,
    integration_types: PERSONAL_INTEGRATION_TYPES,
    contexts: PERSONAL_CONTEXTS,
  },
  {
    name: "CMMNS Distill Claims",
    type: 3,
    integration_types: PERSONAL_INTEGRATION_TYPES,
    contexts: PERSONAL_CONTEXTS,
  },
]);

export const PERSONAL_APP_COMMANDS = Object.freeze([
  ...SLASH_COMMANDS,
  ...MESSAGE_CONTEXT_COMMANDS,
]);

export const MCP_TOOLS = Object.freeze([
  {
    name: "discord_list_authorized_channels",
    description: "List channels in an allowlisted Discord guild where the official bot is invited",
    inputSchema: {
      type: "object",
      properties: {
        guild_id: { type: "string", description: "Allowlisted Discord guild (server) snowflake ID" },
      },
      required: ["guild_id"],
    },
  },
  {
    name: "discord_read_channel_messages",
    description: "Read recent messages from an allowlisted Discord guild channel",
    inputSchema: {
      type: "object",
      properties: {
        guild_id: { type: "string", description: "Allowlisted Discord guild ID" },
        channel_id: { type: "string", description: "Discord channel or thread snowflake ID" },
        limit: { type: "integer", description: "Number of messages to read (1..100, default 25)" },
        before: { type: "string", description: "Optional message ID pagination cursor" },
      },
      required: ["guild_id", "channel_id"],
    },
  },
  {
    name: "discord_run_cmmns_study",
    description: "Run public-research CMMNS Study decomposition + Layer-0 read-only dissection on channel or local content",
    inputSchema: {
      type: "object",
      properties: {
        guild_id: { type: "string", description: "Allowlisted Discord guild ID (or 'local' for offline study)" },
        channel_id: { type: "string", description: "Optional channel ID" },
        title: { type: "string", description: "Title for the study decomposition" },
        text: { type: "string", description: "Text payload to decompose into claims, citations, and equations" },
      },
      required: ["text"],
    },
  },
  {
    name: "discord_post_study_summary",
    description: "Post a verified Study summary with SHA-256 receipt to an allowlisted Discord channel",
    inputSchema: {
      type: "object",
      properties: {
        guild_id: { type: "string", description: "Allowlisted Discord guild ID" },
        channel_id: { type: "string", description: "Discord channel ID" },
        summary: { type: "string", description: "Summary content (max 1900 chars)" },
      },
      required: ["guild_id", "channel_id", "summary"],
    },
  },
  {
    name: "discord_archive_authorized_guild",
    description: "Archive an allowlisted Discord guild's channels, messages, threads, and attachments into a sealed CMMNS Study bundle",
    inputSchema: {
      type: "object",
      properties: {
        guild_id: { type: "string", description: "Allowlisted Discord guild ID" },
        out_dir: { type: "string", description: "Output directory path for the sealed archive bundle" },
        max_pages_per_channel: { type: "integer", description: "Max REST pagination pages per channel (1..20, default 3)" },
        page_size: { type: "integer", description: "Messages per page (1..100, default 50)" },
        download_attachments: { type: "boolean", description: "Download full-res attachment media files into categorized folders" },
        title: { type: "string", description: "Optional archive bundle title" },
      },
      required: ["guild_id", "out_dir"],
    },
  },
  {
    name: "discord_setup_status",
    description: "Check Discord Personal App and Bot configuration readiness, OAuth2 Personal User-Install URL, and local Discord archive count without exposing secrets",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "discord_list_bot_guilds",
    description: "List all Discord servers the configured official bot has joined (GET /users/@me/guilds)",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "discord_register_personal_commands",
    description: "Register all 7 CMMNS User-Installed personal app slash and message context-menu commands (integration_types [0,1], contexts [0,1,2]) so they work in any server or DM",
    inputSchema: {
      type: "object",
      properties: {
        application_id: { type: "string", description: "Discord Application ID (defaults to DISCORD_APPLICATION_ID / config)" },
        guild_id: { type: "string", description: "Optional guild ID to register guild-scoped commands instead of global" },
      },
    },
  },
  {
    name: "discord_ingest_local_archive",
    description: "Ingest and seal a local Discord archive directory (captured by The Commons Chrome extension or Personal App) into the CMMNS Study + Harrington Tri-Channel pipeline",
    inputSchema: {
      type: "object",
      properties: {
        archive_dir: { type: "string", description: "Path to a local Discord capture directory" },
        title: { type: "string", description: "Optional Study title" },
        source_url: { type: "string", description: "Optional source Discord URL" },
      },
      required: ["archive_dir"],
    },
  },
  {
    name: "discord_archive_member_server_via_account",
    description: "Trigger bulk channel or entire-server archival in ANY server you are a member of via your opted-in local Chrome Discord session relay (127.0.0.1, zero server admin needed, zero user token extraction)",
    inputSchema: {
      type: "object",
      properties: {
        guild_id: { type: "string", description: "Discord server (guild) snowflake ID you are a member of" },
        channel_id: { type: "string", description: "Optional channel snowflake ID (required for channel mode)" },
        mode: { type: "string", enum: ["server", "channel", "scan"], description: "Archive entire server, active channel, or scan server channels (default: server)" },
        channel_ids: { type: "array", items: { type: "string" }, description: "Optional subset of channel IDs to archive" },
        max_messages: { type: "integer", description: "Optional max messages per channel (0 = all)" },
        relay_url: { type: "string", description: "Loopback relay base URL (default: http://127.0.0.1:19989)" },
      },
      required: ["guild_id"],
    },
  },
  {
    name: "discord_import_data_package",
    description: "Import and seal an official Discord Account Data Package folder (User Settings -> Data & Privacy -> Request all of my Data) across all servers and DMs into the CMMNS Study pipeline",
    inputSchema: {
      type: "object",
      properties: {
        package_dir: { type: "string", description: "Path to the extracted Discord Data Package folder" },
        out_dir: { type: "string", description: "Output directory for the sealed Study archive" },
        server_query: { type: "string", description: "Optional case-insensitive filter matching server or channel name" },
        title: { type: "string", description: "Optional Study bundle title" },
      },
      required: ["package_dir", "out_dir"],
    },
  },
  {
    name: "cmmns_relay_status",
    description: "Inspect live local Chrome loopback relay status (127.0.0.1:19989) and list all capture-ready non-sensitive browser tabs across any website",
    inputSchema: {
      type: "object",
      properties: {
        relay_url: { type: "string", description: "Loopback relay base URL (default: http://127.0.0.1:19989)" },
      },
    },
  },
  {
    name: "cmmns_any_page_download_all",
    description: "Scan or download all media (images, video, audio, PDFs, 3D/HDRI, datasets) on ANY non-sensitive website via your opted-in Chrome account relay (127.0.0.1)",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Target non-sensitive http/https webpage URL" },
        scroll_steps: { type: "integer", description: "Optional auto-scroll re-scan steps (0..24, default 0)" },
        categories: { type: "array", items: { type: "string" }, description: "Optional category allowlist (image, video, audio, document, model3d, dataset, gif)" },
        max_items: { type: "integer", description: "Maximum files to download (1..250, default 100)" },
        study: { type: "boolean", description: "Route downloads into Study folder (default true)" },
        dry_run_scan_only: { type: "boolean", description: "When true, only scan and return items without downloading" },
        relay_url: { type: "string", description: "Loopback relay base URL (default: http://127.0.0.1:19989)" },
      },
      required: ["url"],
    },
  },
  {
    name: "cmmns_any_page_gather_distill",
    description: "Run live Commons -> Gather -> Distill capture on ANY non-sensitive webpage via Chrome relay, decomposing structure, citations, equations, claims, media, and sealing an optional local Study bundle",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Target non-sensitive http/https webpage URL" },
        save_bundle: { type: "boolean", description: "Save full page + media + Study digest inside Chrome Downloads (default true)" },
        out_dir: { type: "string", description: "Optional local directory to write and seal with processBundle + harrington-tri-channel/1" },
        relay_url: { type: "string", description: "Loopback relay base URL (default: http://127.0.0.1:19989)" },
      },
      required: ["url"],
    },
  },
  {
    name: "cmmns_any_page_provenance_audit",
    description: "Run local Commons provenance, site ownership, state links, rhetoric, persuasion, machine-writing, and offline 6 MB fact-check claims audit on ANY non-sensitive webpage via Chrome relay",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Target non-sensitive http/https webpage URL" },
        relay_url: { type: "string", description: "Loopback relay base URL (default: http://127.0.0.1:19989)" },
      },
      required: ["url"],
    },
  },
  {
    name: "cmmns_run_gather_distill_pipeline",
    description: "Run the deterministic Commons -> Gather -> Distill -> Study pipeline on any local capture directory or text payload, emitting 6 study axes, 7 bottleneck counters, harrington-tri-channel/1, and SHA-256 receipts (plus optional native BuildLang accelerator)",
    inputSchema: {
      type: "object",
      properties: {
        bundle_dir: { type: "string", description: "Existing local capture directory to gather, distill, and seal" },
        out_dir: { type: "string", description: "Output directory when distilling inline text or URL payload" },
        title: { type: "string", description: "Title for the Study bundle" },
        source_url: { type: "string", description: "Source URL for attribution" },
        text: { type: "string", description: "Optional raw text payload to write into out_dir and distill" },
        use_native_accelerator: { type: "boolean", description: "When true and CMMNS_NATIVE_DISTILL_BIN is configured, invoke native BuildLang distill probe" },
      },
    },
  },
]);

export function defaultConfigPath() {
  return path.join(os.homedir(), ".config", "thecommons", "discord-bot.json");
}

export function loadDiscordConfig(configPath = process.env.CMMNS_DISCORD_CONFIG || defaultConfigPath()) {
  let fileCfg = {};
  try {
    if (configPath && existsSync(configPath)) {
      const parsed = JSON.parse(readFileSync(configPath, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) fileCfg = parsed;
    }
  } catch { /* ignore malformed user file; surface via status */ }

  const envAllow = String(process.env.CMMNS_DISCORD_GUILD_ALLOWLIST || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const fileAllow = Array.isArray(fileCfg.guild_allowlist)
    ? fileCfg.guild_allowlist.map((s) => String(s).trim()).filter(Boolean)
    : [];

  return {
    configPath,
    configExists: Boolean(configPath && existsSync(configPath)),
    token: String(process.env.DISCORD_BOT_TOKEN || fileCfg.bot_token || "").trim(),
    applicationId: String(process.env.DISCORD_APPLICATION_ID || fileCfg.application_id || "").trim(),
    publicKey: String(process.env.DISCORD_PUBLIC_KEY || fileCfg.public_key || "").trim(),
    ownerUserId: String(process.env.CMMNS_DISCORD_OWNER_USER_ID || fileCfg.owner_user_id || "").trim(),
    guildAllowlist: envAllow.length ? envAllow : fileAllow,
    archiveRoot: String(
      process.env.CMMNS_DISCORD_ARCHIVE_ROOT ||
      fileCfg.archive_root ||
      path.join(os.homedir(), "Downloads", "CMMNS", "study", "discord")
    ),
    relayUrl: String(process.env.CMMNS_RELAY_URL || fileCfg.relay_url || "http://127.0.0.1:19989"),
  };
}

export function buildPersonalInstallUrls(applicationId) {
  const id = String(applicationId || "").trim();
  if (!/^\d{15,22}$/.test(id)) return { user_install_url: null, guild_install_url: null };
  return {
    user_install_url: `https://discord.com/oauth2/authorize?client_id=${id}&integration_type=1&scope=applications.commands`,
    guild_install_url: `https://discord.com/oauth2/authorize?client_id=${id}&permissions=66560&integration_type=0&scope=bot%20applications.commands`,
  };
}

export function validateBotToken(token) {
  if (typeof token !== "string" || !token.trim()) {
    return { ok: false, reason: "missing_bot_token", detail: "Official DISCORD_BOT_TOKEN is required" };
  }
  const t = token.trim();
  if (/^(Bearer|User|mfa\.)/i.test(t)) {
    return { ok: false, reason: "self_bot_token_refused", detail: "Self-bot or user tokens are strictly forbidden; use an official Discord Bot token" };
  }
  const stripped = t.startsWith("Bot ") ? t.slice(4).trim() : t;
  if (stripped.length < 16 || /\s/.test(stripped) || /^mfa\./i.test(stripped)) {
    return { ok: false, reason: "invalid_bot_token", detail: "Malformed Discord Bot token" };
  }
  return { ok: true, header: `Bot ${stripped}` };
}

export function validateBotAuthorizationHeader(authHeader) {
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bot ")) {
    return { ok: false, reason: "self_bot_token_refused", detail: "Authorization header must strictly use official 'Bot <token>' prefix" };
  }
  return validateBotToken(authHeader);
}

export function buildDiscordReceipt(fields) {
  const payload = {
    schema: DISCORD_RECEIPT_SCHEMA,
    verdict: fields.verdict,
    reason: fields.reason,
    surface: String(fields.surface || "mcp"),
    operation: String(fields.operation || ""),
    guild_id: String(fields.guild_id || ""),
    channel_id: String(fields.channel_id || ""),
    input_sha256: sha256Hex(canonicalJson(fields.input ?? {})),
    output_sha256: sha256Hex(canonicalJson(fields.output ?? {})),
    timestamp_ms: Number.isFinite(fields.timestamp_ms) ? Math.trunc(fields.timestamp_ms) : 0,
  };
  return { ...payload, receipt_sha256: sha256Hex(canonicalJson(payload)) };
}

export function verifyDiscordReceipt(receipt) {
  if (!receipt || typeof receipt !== "object" || typeof receipt.receipt_sha256 !== "string") {
    return { ok: false, reason: "malformed_receipt" };
  }
  const { receipt_sha256, ...payload } = receipt;
  if (payload.schema !== DISCORD_RECEIPT_SCHEMA) {
    return { ok: false, reason: "invalid_schema" };
  }
  const expected = sha256Hex(canonicalJson(payload));
  if (expected !== receipt_sha256) {
    return { ok: false, reason: "receipt_digest_mismatch", expected, actual: receipt_sha256 };
  }
  return { ok: true, receipt_sha256: expected };
}

export function createDiscordBotClient(options = {}) {
  const tokenCheck = validateBotToken(options.token ?? process.env.DISCORD_BOT_TOKEN ?? "");
  if (!tokenCheck.ok) {
    throw new Error(`${tokenCheck.reason}: ${tokenCheck.detail}`);
  }
  const authHeader = tokenCheck.header;
  const apiBase = options.apiBase || DISCORD_API_BASE;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const maxRetries = Number.isInteger(options.maxRetries) ? options.maxRetries : 2;
  const sleepFn = options.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));

  async function request(method, apiPath, body = null) {
    const authCheck = validateBotAuthorizationHeader(authHeader);
    if (!authCheck.ok) throw new Error(authCheck.reason);

    let attempt = 0;
    while (true) {
      const headers = {
        Authorization: authHeader,
        "User-Agent": "CMMNS-Discord-MCP/1.1 (https://github.com/HarperZ9/thecommons)",
      };
      const init = { method, headers };
      if (body !== null) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }
      const res = await fetchImpl(`${apiBase}${apiPath}`, init);
      if (res.status === 429 && attempt < maxRetries) {
        let retryMs = 500;
        try {
          const j = await res.json();
          if (typeof j.retry_after === "number" && j.retry_after >= 0) retryMs = Math.min(5000, Math.ceil(j.retry_after * 1000));
        } catch { /* fallback */ }
        attempt += 1;
        await sleepFn(retryMs);
        continue;
      }
      if (!res.ok) {
        throw new Error(`discord_api_http_${res.status}`);
      }
      return res.json();
    }
  }

  async function downloadAttachmentBytes(rawUrl, maxBytes = 64 * 1024 * 1024) {
    const u = new URL(String(rawUrl || ""));
    if (u.protocol !== "https:") throw new Error("non_https_attachment_refused");
    const res = await fetchImpl(u.toString(), { method: "GET" });
    if (!res.ok) throw new Error(`attachment_http_${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error("attachment_exceeds_max_bytes");
    return buf;
  }

  return {
    getAuthorizationHeader: () => authHeader,
    listCurrentUserGuilds: () => request("GET", "/users/@me/guilds"),
    listGuildChannels: (guildId) => request("GET", `/guilds/${encodeURIComponent(guildId)}/channels`),
    listActiveThreads: async (guildId) => {
      try {
        const res = await request("GET", `/guilds/${encodeURIComponent(guildId)}/threads/active`);
        return Array.isArray(res && res.threads) ? res.threads : [];
      } catch {
        return [];
      }
    },
    readChannelMessages: (channelId, limit = 25, before = null) => {
      const lim = Math.max(1, Math.min(100, Number(limit) || 25));
      const qs = before ? `limit=${lim}&before=${encodeURIComponent(String(before))}` : `limit=${lim}`;
      return request("GET", `/channels/${encodeURIComponent(channelId)}/messages?${qs}`);
    },
    postChannelMessage: (channelId, content) => request("POST", `/channels/${encodeURIComponent(channelId)}/messages`, { content: String(content || "").slice(0, 1900) }),
    registerGlobalCommands: (appId, commands = PERSONAL_APP_COMMANDS) =>
      request("PUT", `/applications/${encodeURIComponent(appId)}/commands`, commands),
    registerGuildCommands: (appId, guildId, commands = PERSONAL_APP_COMMANDS) =>
      request("PUT", `/applications/${encodeURIComponent(appId)}/guilds/${encodeURIComponent(guildId)}/commands`, commands),
    downloadAttachmentBytes,
  };
}

function isReadableChannel(ch) {
  if (!ch || !ch.id) return false;
  if (ch.type === undefined || ch.type === null) return true;
  // Discord channel types: 0 GUILD_TEXT, 5 GUILD_ANNOUNCEMENT, 10/11/12 threads, 15 GUILD_FORUM.
  return [0, 5, 10, 11, 12, 15].includes(Number(ch.type));
}

function safeFilePart(name, fallback = "file.bin") {
  const base = path.basename(String(name || fallback)).replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^\.+/, "");
  return (base || fallback).slice(0, 96);
}

export async function archiveAuthorizedGuild(botClient, opts = {}) {
  const guildId = String(opts.guild_id || "");
  const outDir = String(opts.out_dir || "");
  if (!outDir) throw new Error("missing_out_dir");
  const maxPages = Math.max(1, Math.min(20, Number(opts.max_pages_per_channel) || 3));
  const pageSize = Math.max(1, Math.min(100, Number(opts.page_size) || 50));
  const downloadAttachments = opts.download_attachments === true;

  const rawChannels = await botClient.listGuildChannels(guildId);
  const channels = (Array.isArray(rawChannels) ? rawChannels : []).filter(isReadableChannel);
  const threads = typeof botClient.listActiveThreads === "function" ? await botClient.listActiveThreads(guildId) : [];
  const targets = [...channels, ...(Array.isArray(threads) ? threads : [])];

  mkdirSync(path.join(outDir, "channels"), { recursive: true });
  const attachments = [];
  let downloadedFiles = 0;
  const digestLines = [`# Discord Guild Archive (${guildId})`, ""];
  let totalMessages = 0;

  for (const ch of targets) {
    const chId = String(ch.id || "");
    if (!chId) continue;
    const collected = [];
    let before = null;
    for (let page = 0; page < maxPages; page++) {
      let batch;
      try {
        batch = await botClient.readChannelMessages(chId, pageSize, before);
      } catch {
        break;
      }
      if (!Array.isArray(batch) || batch.length === 0) break;
      collected.push(...batch);
      if (batch.length < pageSize) break;
      before = batch[batch.length - 1].id;
      if (!before) break;
    }
    totalMessages += collected.length;
    writeFileSync(path.join(outDir, "channels", `${chId}.json`), `${JSON.stringify({ channel: ch, messages: collected }, null, 2)}\n`, "utf8");
    digestLines.push(`## Channel ${ch.name || chId} (${chId})`);
    for (const m of collected) {
      if (m.content) digestLines.push(`- ${m.content}`);
      if (Array.isArray(m.attachments)) {
        for (const a of m.attachments) {
          const rec = {
            channel_id: chId,
            message_id: m.id,
            filename: a.filename || "",
            url: a.url || "",
            size: Number(a.size) || 0,
            content_type: a.content_type || "",
            local_rel: null,
          };
          if (downloadAttachments && a.url && typeof botClient.downloadAttachmentBytes === "function") {
            try {
              const kind = classifyMediaKind({ url: a.url, mime: a.content_type || "" });
              const sub = subfolderForKind(kind);
              const attDir = path.join(outDir, "attachments", sub);
              mkdirSync(attDir, { recursive: true });
              const fname = `${safeFilePart(m.id, "msg")}_${safeFilePart(a.filename, "attachment.bin")}`;
              const bytes = await botClient.downloadAttachmentBytes(a.url);
              writeFileSync(path.join(attDir, fname), bytes);
              rec.local_rel = `attachments/${sub}/${fname}`;
              rec.sha256 = sha256Hex(bytes);
              downloadedFiles += 1;
            } catch (err) {
              rec.download_error = String(err && err.message || err);
            }
          }
          attachments.push(rec);
        }
      }
    }
    digestLines.push("");
  }

  writeFileSync(path.join(outDir, "guild_manifest.json"), `${JSON.stringify({ guild_id: guildId, channels_count: channels.length, threads_count: threads.length, total_messages: totalMessages, downloaded_files: downloadedFiles }, null, 2)}\n`, "utf8");
  writeFileSync(path.join(outDir, "attachments_manifest.json"), `${JSON.stringify({ count: attachments.length, downloaded_files: downloadedFiles, attachments }, null, 2)}\n`, "utf8");
  writeFileSync(path.join(outDir, "archive_digest.md"), `${digestLines.join("\n")}\n`, "utf8");

  const bundleRes = processBundle(outDir, {
    title: opts.title || `Discord Guild Archive ${guildId}`,
    sourceUrl: `https://discord.com/channels/${guildId}`,
    license: "public-research",
    intakeIso: opts.intakeIso || new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  });
  return {
    ok: bundleRes.ok,
    verdict: bundleRes.verdict,
    reason: bundleRes.reason,
    guild_id: guildId,
    channels_count: channels.length,
    threads_count: threads.length,
    total_messages: totalMessages,
    attachments_count: attachments.length,
    downloaded_files: downloadedFiles,
    study: bundleRes.study,
    mcp_dispatch: bundleRes.mcpDispatch,
  };
}

export async function archivePersonalMessage(msg, opts = {}) {
  const archiveRoot = String(opts.archiveRoot || loadDiscordConfig().archiveRoot);
  const guildId = String(opts.guildId || "dm");
  const channelId = String(opts.channelId || "unknown");
  const msgId = String((msg && msg.id) || Date.now());
  const outDir = path.join(archiveRoot, `personal-${guildId}-${channelId}-${msgId}`);
  mkdirSync(outDir, { recursive: true });

  const author = (msg && msg.author && (msg.author.global_name || msg.author.username)) || "discord-user";
  const content = String((msg && msg.content) || "");
  const embeds = Array.isArray(msg && msg.embeds) ? msg.embeds : [];
  const rawAtts = Array.isArray(msg && msg.attachments) ? msg.attachments : [];
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const savedAttachments = [];

  if (opts.downloadAttachments !== false && typeof fetchImpl === "function") {
    for (const a of rawAtts) {
      if (!a || !a.url || !/^https:\/\//i.test(String(a.url))) continue;
      try {
        const res = await fetchImpl(String(a.url), { method: "GET" });
        if (!res.ok) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 64 * 1024 * 1024) continue;
        const kind = classifyMediaKind({ url: a.url, mime: a.content_type || "" });
        const sub = subfolderForKind(kind);
        const attDir = path.join(outDir, "attachments", sub);
        mkdirSync(attDir, { recursive: true });
        const fname = safeFilePart(a.filename, "attachment.bin");
        writeFileSync(path.join(attDir, fname), buf);
        savedAttachments.push({ filename: fname, rel: `attachments/${sub}/${fname}`, url: a.url, bytes: buf.length, sha256: sha256Hex(buf), kind });
      } catch { /* best effort per attachment */ }
    }
  }

  const embedLines = embeds.flatMap((em) => [em.title, em.description, em.url, em.image && em.image.url].filter(Boolean));
  const md = [
    "---",
    'format: "daylight.sidecar/1"',
    'site: "discord"',
    'adapter: "discord-personal-app"',
    `guild_id: ${JSON.stringify(guildId)}`,
    `channel_id: ${JSON.stringify(channelId)}`,
    `message_id: ${JSON.stringify(msgId)}`,
    `author: ${JSON.stringify(author)}`,
    `attachments_saved: ${savedAttachments.length}`,
    'workflow_hints: ["civic_audit","distill_media","research_verify"]',
    "deconstruct_ready: true",
    "---",
    "",
    `# Discord Message ${msgId} by ${author}`,
    "",
    content || "[media only]",
    ...(embedLines.length ? ["", "## Embeds", "", ...embedLines.map((l) => `- ${l}`)] : []),
    ...(savedAttachments.length ? ["", "## Attachments", "", ...savedAttachments.map((a) => `- [${a.kind}] ${a.rel} (${a.bytes} bytes)`)] : []),
    "",
  ].join("\n");

  writeFileSync(path.join(outDir, `message-${msgId}.json`), `${JSON.stringify({ guild_id: guildId, channel_id: channelId, message: msg, saved_attachments: savedAttachments }, null, 2)}\n`, "utf8");
  writeFileSync(path.join(outDir, `message-${msgId}.md`), md, "utf8");

  const bundleRes = processBundle(outDir, {
    title: `Discord Personal Capture ${author} ${msgId}`,
    sourceUrl: `https://discord.com/channels/${guildId}/${channelId}/${msgId}`,
    license: "public-research",
    intakeIso: opts.intakeIso || new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  });
  return {
    ok: bundleRes.ok,
    verdict: bundleRes.verdict,
    reason: bundleRes.reason,
    out_dir: outDir,
    attachments_saved: savedAttachments.length,
    study: bundleRes.study,
    mcp_dispatch: bundleRes.mcpDispatch,
  };
}

function decomposeTextPayload(title, text, attachments = []) {
  const lines = String(text || "").split(/\r?\n/);
  const claims = [];
  const citations = new Set();
  const equations = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    for (const m of line.matchAll(/arXiv:\d{4}\.\d{4,5}(?:v\d+)?/gi)) citations.add(m[0]);
    for (const m of line.matchAll(/\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/g)) citations.add(`doi:${m[0]}`);
    for (const m of line.matchAll(/https?:\/\/[^\s)>\]"']+/g)) citations.add(m[0]);
    for (const m of line.matchAll(/\$\$([^$]+)\$\$|\$([^$\n]{3,120})\$/g)) {
      equations.push({ line: i + 1, expr: (m[1] || m[2]).trim() });
    }
    if (/^[-*]?\s*(claim|finding|result|benchmark):/i.test(line) || (/\b(\d+(?:\.\d+)?x|\d+(?:\.\d+)?%|\d+\/\d+)\b/.test(line) && line.length >= 20)) {
      claims.push({ line: i + 1, text: line.replace(/^[-*]\s*/, "") });
    }
  }

  const media_inventory = attachments.map((att) => {
    const raw = Buffer.isBuffer(att.bytes) ? att.bytes : Buffer.from(att.bytes || "", "utf8");
    const ext = att.name && att.name.includes(".") ? att.name.slice(att.name.lastIndexOf(".")).toLowerCase() : "";
    return {
      rel: String(att.name || "attachment.bin"),
      kind: ext === ".png" || ext === ".jpg" ? "image" : ext === ".wav" ? "audio" : "binary",
      ext,
      bytes: raw.length,
      sha256: sha256Hex(raw),
      layer0: dissectArtifactReadOnly(raw, ext),
    };
  });

  const decomposition = {
    claims,
    citations: Array.from(citations).sort(),
    equations,
    media_inventory,
    corpusText: String(text || ""),
  };
  const studySha = sha256Hex(canonicalJson({ title, ...decomposition }));
  const routing = buildRoutingManifest(title, decomposition, studySha);
  const seal = { files: media_inventory, sha256sums_digest: studySha };
  const mcpDispatch = buildMcpDispatchPlan(title, decomposition, routing, studySha, seal);
  return {
    title,
    study_sha256: studySha,
    bounds: {
      verified: { claims_extracted: claims.length, attachments_dissected: media_inventory.length },
      unverified: { external_citations: decomposition.citations },
    },
    claims,
    citations: decomposition.citations,
    equations,
    media_inventory,
    routing,
    mcp_dispatch: mcpDispatch,
  };
}

function listLocalDiscordArchives(archiveRoot) {
  const dirs = [];
  const candidates = [
    archiveRoot,
    path.join(os.homedir(), "Downloads", "CMMNS", "study", "discord"),
    path.join(os.homedir(), "Downloads", "CMMNS", "discord"),
    path.join(os.homedir(), "Downloads", "Daylight", "study", "discord"),
  ];
  const seen = new Set();
  for (const root of candidates) {
    if (!root || seen.has(root) || !existsSync(root)) continue;
    seen.add(root);
    try {
      for (const name of readdirSync(root)) {
        const full = path.join(root, name);
        if (statSync(full).isDirectory()) dirs.push(full);
      }
    } catch { /* ignore unreadable dir */ }
  }
  return dirs.slice(0, 100);
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell); cell = "";
    } else if (ch === "\n") {
      row.push(cell); rows.push(row); row = []; cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).filter((r) => r.some((v) => v.trim())).map((r) => {
    const obj = {};
    for (let i = 0; i < header.length; i++) obj[header[i]] = r[i] ?? "";
    return {
      id: obj.id || "",
      timestamp: obj.timestamp || "",
      content: obj.contents || obj.content || "",
      attachments: obj.attachments ? String(obj.attachments).split(/\s+/).filter((u) => /^https?:/i.test(u)).map((url) => ({ url, filename: path.basename(url.split("?")[0]) })) : [],
    };
  });
}

export function importDiscordDataPackage(opts = {}) {
  const packageDir = String(opts.package_dir || "").trim();
  const outDir = String(opts.out_dir || "").trim();
  if (!packageDir || !existsSync(packageDir)) throw new Error("missing_package_dir");
  if (!outDir) throw new Error("missing_out_dir");

  const query = String(opts.server_query || "").trim().toLowerCase();
  const messagesRoot = existsSync(path.join(packageDir, "messages")) ? path.join(packageDir, "messages") : packageDir;
  const serversIdxPath = path.join(packageDir, "servers", "index.json");
  const msgsIdxPath = path.join(messagesRoot, "index.json");
  let serversIndex = {};
  let messagesIndex = {};
  try { if (existsSync(serversIdxPath)) serversIndex = JSON.parse(readFileSync(serversIdxPath, "utf8")); } catch { /* ignore */ }
  try { if (existsSync(msgsIdxPath)) messagesIndex = JSON.parse(readFileSync(msgsIdxPath, "utf8")); } catch { /* ignore */ }

  mkdirSync(path.join(outDir, "channels"), { recursive: true });
  const digestLines = [`# Discord Official Account Data Package Archive`, ""];
  const attachments = [];
  const importedChannels = [];
  let totalMessages = 0;

  for (const entry of readdirSync(messagesRoot)) {
    const chDir = path.join(messagesRoot, entry);
    if (!statSync(chDir).isDirectory()) continue;
    const chMetaPath = path.join(chDir, "channel.json");
    const jsonMsgsPath = path.join(chDir, "messages.json");
    const csvMsgsPath = path.join(chDir, "messages.csv");
    if (!existsSync(jsonMsgsPath) && !existsSync(csvMsgsPath)) continue;

    let chMeta = {};
    try { if (existsSync(chMetaPath)) chMeta = JSON.parse(readFileSync(chMetaPath, "utf8")); } catch { /* ignore */ }
    const chId = String(chMeta.id || entry.replace(/^c/, ""));
    const guildId = String((chMeta.guild && chMeta.guild.id) || "dm");
    const guildName = String((chMeta.guild && chMeta.guild.name) || serversIndex[guildId] || (guildId === "dm" ? "Direct Messages" : guildId));
    const chName = String(chMeta.name || messagesIndex[chId] || chId);
    if (query && !`${guildName} ${chName} ${chId} ${guildId}`.toLowerCase().includes(query)) continue;

    let msgs = [];
    if (existsSync(jsonMsgsPath)) {
      try {
        const raw = JSON.parse(readFileSync(jsonMsgsPath, "utf8"));
        msgs = (Array.isArray(raw) ? raw : []).map((m) => ({
          id: String(m.ID || m.id || ""),
          timestamp: String(m.Timestamp || m.timestamp || ""),
          content: String(m.Contents || m.content || ""),
          attachments: typeof m.Attachments === "string"
            ? m.Attachments.split(/\s+/).filter((u) => /^https?:/i.test(u)).map((url) => ({ url, filename: path.basename(url.split("?")[0]) }))
            : Array.isArray(m.attachments) ? m.attachments : [],
        }));
      } catch { msgs = []; }
    } else if (existsSync(csvMsgsPath)) {
      msgs = parseCsvRows(readFileSync(csvMsgsPath, "utf8"));
    }

    totalMessages += msgs.length;
    importedChannels.push({ guild_id: guildId, guild_name: guildName, channel_id: chId, channel_name: chName, message_count: msgs.length });
    writeFileSync(path.join(outDir, "channels", `${safeFilePart(chId, "ch")}.json`), `${JSON.stringify({ guild_id: guildId, guild_name: guildName, channel_id: chId, channel_name: chName, messages: msgs }, null, 2)}\n`, "utf8");
    digestLines.push(`## ${guildName}: #${chName} (${chId})`);
    for (const m of msgs) {
      if (m.content) digestLines.push(`- ${m.content}`);
      for (const a of m.attachments || []) {
        if (a && a.url) attachments.push({ guild_id: guildId, channel_id: chId, message_id: m.id, url: a.url, filename: a.filename || "" });
      }
    }
    digestLines.push("");
  }

  writeFileSync(path.join(outDir, "package_manifest.json"), `${JSON.stringify({ channels_count: importedChannels.length, total_messages: totalMessages, attachments_count: attachments.length, channels: importedChannels }, null, 2)}\n`, "utf8");
  writeFileSync(path.join(outDir, "attachments_manifest.json"), `${JSON.stringify({ count: attachments.length, attachments }, null, 2)}\n`, "utf8");
  writeFileSync(path.join(outDir, "archive_digest.md"), `${digestLines.join("\n")}\n`, "utf8");

  const bundleRes = processBundle(outDir, {
    title: opts.title || "Discord Account Data Package Study",
    sourceUrl: "https://discord.com/channels/@me",
    license: "public-research",
    intakeIso: opts.intakeIso || new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  });
  return {
    ok: bundleRes.ok,
    verdict: bundleRes.verdict,
    reason: bundleRes.reason,
    channels_count: importedChannels.length,
    total_messages: totalMessages,
    attachments_count: attachments.length,
    study: bundleRes.study,
    mcp_dispatch: bundleRes.mcpDispatch,
  };
}

function isStrictLoopbackHttp(raw) {
  try {
    const u = new URL(String(raw || ""));
    const port = Number(u.port);
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && !u.username && !u.password && Number.isInteger(port) && port >= 1 && port <= 65535;
  } catch {
    return false;
  }
}

export function createDiscordCmmnsMcpServer(options = {}) {
  const cfgPath = options.configPath || process.env.CMMNS_DISCORD_CONFIG || defaultConfigPath();
  const explicitAllowlist = Array.isArray(options.guildAllowlist) ? options.guildAllowlist.map(String) : null;
  const fixedBotClient = options.botClient || null;
  const nowFn = typeof options.now === "function" ? options.now : () => Date.now();

  function liveConfig() {
    const cfg = loadDiscordConfig(cfgPath);
    if (options.token) cfg.token = String(options.token);
    if (options.applicationId) cfg.applicationId = String(options.applicationId);
    if (options.publicKey) cfg.publicKey = String(options.publicKey);
    if (explicitAllowlist !== null) cfg.guildAllowlist = explicitAllowlist;
    if (options.archiveRoot) cfg.archiveRoot = String(options.archiveRoot);
    if (options.relayUrl) cfg.relayUrl = String(options.relayUrl);
    return cfg;
  }

  function resolveBotClient() {
    if (fixedBotClient) return { ok: true, client: fixedBotClient };
    const cfg = liveConfig();
    const check = validateBotToken(cfg.token);
    if (!check.ok) return { ok: false, reason: check.reason, detail: check.detail };
    return {
      ok: true,
      client: createDiscordBotClient({
        token: cfg.token,
        apiBase: options.apiBase,
        fetchImpl: options.fetchImpl,
        maxRetries: options.maxRetries,
        sleep: options.sleep,
      }),
    };
  }

  function checkGuild(guildId) {
    const gid = String(guildId || "");
    const allow = new Set(liveConfig().guildAllowlist.map(String));
    if (!gid || !allow.has(gid)) {
      return { ok: false, reason: "guild_not_allowlisted", detail: `Guild "${gid}" is not in the explicit guild_allowlist` };
    }
    return { ok: true, guildId: gid };
  }

  async function callTool(name, args = {}) {
    const ts = Number.isFinite(args.timestamp_ms) ? args.timestamp_ms : nowFn();
    const guildId = String(args.guild_id || "");
    const channelId = String(args.channel_id || "");

    const refuse = (reason, detail) => {
      const receipt = buildDiscordReceipt({
        verdict: "REFUSE", reason, surface: "mcp", operation: name,
        guild_id: guildId, channel_id: channelId, input: args, output: { detail }, timestamp_ms: ts,
      });
      return { ok: false, verdict: "REFUSE", reason, detail, receipt };
    };

    // Offline and setup tools work immediately with zero Discord Bot token required.
    if (name === "discord_setup_status") {
      const cfg = liveConfig();
      const tokenValid = validateBotToken(cfg.token);
      const urls = buildPersonalInstallUrls(cfg.applicationId);
      const localArchives = listLocalDiscordArchives(cfg.archiveRoot);
      const out = {
        mode: "official_personal_user_install_and_guild_bot",
        config_path: cfg.configPath,
        config_exists: cfg.configExists,
        has_bot_token: tokenValid.ok,
        token_status: tokenValid.ok ? "configured_official_bot" : tokenValid.reason,
        has_application_id: /^\d{15,22}$/.test(cfg.applicationId),
        has_public_key: /^[0-9a-f]{64}$/i.test(cfg.publicKey),
        guild_allowlist_count: cfg.guildAllowlist.length,
        archive_root: cfg.archiveRoot,
        local_archives_found: localArchives.length,
        local_archives: localArchives,
        ...urls,
        commands_ready: PERSONAL_APP_COMMANDS.map((c) => ({ name: c.name, type: c.type, integration_types: c.integration_types, contexts: c.contexts })),
      };
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "setup_status_reported", surface: "mcp", operation: name,
        guild_id: "", channel_id: "", input: {}, output: { has_bot_token: out.has_bot_token, local_archives_found: out.local_archives_found }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: out, receipt };
    }

    if (name === "discord_ingest_local_archive") {
      const archiveDir = String(args.archive_dir || "").trim();
      if (!archiveDir || !existsSync(archiveDir)) return refuse("missing_archive_dir", "archive_dir must point to an existing local Discord capture directory");
      const bundleRes = processBundle(archiveDir, {
        title: args.title || `Local Discord Archive ${path.basename(archiveDir)}`,
        sourceUrl: args.source_url || "https://discord.com/channels/@me",
        license: "public-research",
        intakeIso: args.intakeIso || new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      });
      if (!bundleRes.ok) return refuse(bundleRes.reason || "ingest_refused", "Local archive blocked by public-research policy");
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "local_archive_ingested_and_sealed", surface: "mcp", operation: name,
        guild_id: guildId || "local", channel_id: channelId,
        input: { archive_dir: archiveDir },
        output: { study_receipt_sha256: bundleRes.study.receipt_sha256, mcp_dispatch_sha256: bundleRes.mcpDispatch.dispatch_sha256 },
        timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: { archive_dir: archiveDir, study: bundleRes.study, mcp_dispatch: bundleRes.mcpDispatch }, receipt };
    }

    if (name === "discord_archive_member_server_via_account") {
      if (!guildId) return refuse("missing_guild_id", "guild_id is required");
      const mode = ["server", "channel", "scan"].includes(String(args.mode || "server")) ? String(args.mode || "server") : "server";
      const action = mode === "channel" ? "discord_archive_channel" : mode === "scan" ? "discord_scan_server" : "discord_archive_server";
      const relayBase = String(args.relay_url || liveConfig().relayUrl || "http://127.0.0.1:19989").replace(/\/+$/, "");
      if (!isStrictLoopbackHttp(relayBase)) return refuse("non_loopback_relay_refused", "Relay URL must strictly use http://127.0.0.1:<port>");
      const fetchImpl = options.fetchImpl || globalThis.fetch;
      const targetUrl = `https://discord.com/channels/${encodeURIComponent(guildId)}${channelId ? `/${encodeURIComponent(channelId)}` : ""}`;
      let relayRes;
      try {
        const r = await fetchImpl(`${relayBase}/command`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            targetUrl,
            approved: true,
            params: {
              guild_id: guildId,
              channel_id: channelId,
              channel_ids: Array.isArray(args.channel_ids) ? args.channel_ids : null,
              max_messages: Number(args.max_messages) || 0,
              scroll_history: args.scroll_history !== false,
            },
          }),
        });
        relayRes = await r.json();
        if (!r.ok || !relayRes.ok) {
          return refuse(
            relayRes.reason || `relay_http_${r.status}`,
            relayRes.detail || "Enable Local MCP Relay (127.0.0.1:19989) in the CMMNS Discord extension drawer and run `npm run discord:serve`."
          );
        }
      } catch (err) {
        return refuse("relay_unreachable", `Could not reach local loopback relay at ${relayBase} (${err && err.message || err}). Run 'node mcp/discord-personal-app.mjs serve --relay' and click 'MCP Relay: On' in Chrome Discord.`);
      }
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW",
        reason: "member_server_archive_dispatched_via_account_relay",
        surface: "mcp",
        operation: name,
        guild_id: guildId,
        channel_id: channelId,
        input: { guild_id: guildId, channel_id: channelId, mode },
        output: { action, relay_result: relayRes.result || relayRes },
        timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: { mode, action, target_url: targetUrl, relay: relayRes }, receipt };
    }

    if (name === "discord_import_data_package") {
      if (!args.package_dir || !existsSync(String(args.package_dir))) {
        return refuse("missing_package_dir", "package_dir must point to an extracted Discord Account Data Package directory");
      }
      if (!args.out_dir) return refuse("missing_out_dir", "out_dir is required");
      const imp = importDiscordDataPackage(args);
      if (!imp.ok) return refuse(imp.reason || "import_refused", "Discord Data Package blocked by public-research policy");
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW",
        reason: "discord_data_package_imported_and_sealed",
        surface: "mcp",
        operation: name,
        guild_id: "account-package",
        channel_id: "",
        input: { package_dir: args.package_dir, server_query: args.server_query || "" },
        output: { channels_count: imp.channels_count, total_messages: imp.total_messages, study_receipt_sha256: imp.study.receipt_sha256 },
        timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: imp, receipt };
    }

    if (name === "cmmns_relay_status") {
      const relayBase = String(args.relay_url || liveConfig().relayUrl || "http://127.0.0.1:19989").replace(/\/+$/, "");
      if (!isStrictLoopbackHttp(relayBase)) return refuse("non_loopback_relay_refused", "Relay URL must strictly use http://127.0.0.1:<port>");
      const fetchImpl = options.fetchImpl || globalThis.fetch;
      try {
        const [stRes, tabsRes] = await Promise.all([
          fetchImpl(`${relayBase}/status`),
          fetchImpl(`${relayBase}/tabs`),
        ]);
        const status = await stRes.json();
        const tabs = await tabsRes.json();
        const out = { relay_url: relayBase, status, tabs: Array.isArray(tabs && tabs.tabs) ? tabs.tabs : [] };
        const receipt = buildDiscordReceipt({
          verdict: "ALLOW", reason: "relay_status_inspected", surface: "mcp", operation: name,
          guild_id: "web", channel_id: "", input: { relay_url: relayBase }, output: { state: status.state, tabs_count: out.tabs.length }, timestamp_ms: ts,
        });
        return { ok: true, verdict: "ALLOW", result: out, receipt };
      } catch (err) {
        return refuse("relay_unreachable", `Could not reach local loopback relay at ${relayBase} (${err && err.message || err}). Run 'npm run discord:serve' and turn on MCP Relay in The Commons Suite.`);
      }
    }

    if (name === "cmmns_any_page_download_all" || name === "cmmns_any_page_gather_distill" || name === "cmmns_any_page_provenance_audit") {
      const targetUrl = String(args.url || "").trim();
      const targetCheck = checkTargetOriginPolicy(targetUrl, args.context || {});
      if (!targetCheck.ok) return refuse(targetCheck.reason, targetCheck.detail);
      const relayBase = String(args.relay_url || liveConfig().relayUrl || "http://127.0.0.1:19989").replace(/\/+$/, "");
      if (!isStrictLoopbackHttp(relayBase)) return refuse("non_loopback_relay_refused", "Relay URL must strictly use http://127.0.0.1:<port>");
      const action = name === "cmmns_any_page_download_all"
        ? (args.dry_run_scan_only ? "web_scan_media" : "web_download_all_media")
        : name === "cmmns_any_page_gather_distill"
          ? "web_gather_distill"
          : "web_provenance_audit";
      const fetchImpl = options.fetchImpl || globalThis.fetch;
      let relayRes;
      try {
        const r = await fetchImpl(`${relayBase}/command`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            targetUrl,
            approved: true,
            params: {
              scroll_steps: Number(args.scroll_steps) || 0,
              categories: Array.isArray(args.categories) ? args.categories : null,
              max_items: Number(args.max_items) || 100,
              study: args.study !== false,
              save_bundle: args.save_bundle !== false,
              open_if_missing: args.open_if_missing !== false,
            },
          }),
        });
        relayRes = await r.json();
        if (!r.ok || !relayRes.ok) {
          return refuse(
            relayRes.reason || `relay_http_${r.status}`,
            relayRes.detail || "Enable Local MCP Relay (127.0.0.1:19989) in The Commons Suite dock and run 'npm run discord:serve'."
          );
        }
      } catch (err) {
        return refuse("relay_unreachable", `Could not reach local loopback relay at ${relayBase} (${err && err.message || err}).`);
      }

      let sealedBundle = null;
      if (name === "cmmns_any_page_gather_distill" && args.out_dir) {
        const outDir = String(args.out_dir);
        mkdirSync(outDir, { recursive: true });
        const detail = (relayRes.result && relayRes.result.detail) || relayRes.detail || {};
        const summary = detail.summary || detail;
        writeFileSync(path.join(outDir, "page-gather.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");
        const mdText = [
          `# ${(summary && summary.title) || targetUrl}`,
          `Source: ${targetUrl}`,
          "",
          String((summary && summary.textExcerpt) || ""),
          "",
          ...(Array.isArray(summary && summary.citations) ? ["## Citations", ...summary.citations.map((c) => `- ${c}`)] : []),
        ].join("\n");
        writeFileSync(path.join(outDir, "notes.md"), `${mdText}\n`, "utf8");
        sealedBundle = processBundle(outDir, {
          title: (summary && summary.title) || `Web Gather ${targetCheck.hostname}`,
          sourceUrl: targetUrl,
          license: "public-research",
          intakeIso: args.intakeIso || new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        });
      }
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW",
        reason: `${action}_completed`,
        surface: "mcp",
        operation: name,
        guild_id: "web",
        channel_id: targetCheck.hostname,
        input: { url: targetUrl, action },
        output: { action, sealed: Boolean(sealedBundle && sealedBundle.ok) },
        timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: { action, target_url: targetUrl, relay: relayRes, sealed_bundle: sealedBundle }, receipt };
    }

    if (name === "cmmns_run_gather_distill_pipeline") {
      let targetDir = String(args.bundle_dir || "").trim();
      const sourceUrl = String(args.source_url || "https://example.org/study");
      const title = String(args.title || (targetDir ? `Gather Distill ${path.basename(targetDir)}` : "Gather Distill Study"));
      if (!targetDir) {
        if (!args.out_dir || !args.text) {
          return refuse("missing_pipeline_input", "Provide either bundle_dir (existing directory) or both out_dir and text");
        }
        const policy = checkPublicResearchPolicy({ title }, String(args.text));
        if (!policy.ok) return refuse(policy.reason, policy.detail);
        targetDir = String(args.out_dir);
        mkdirSync(targetDir, { recursive: true });
        writeFileSync(path.join(targetDir, "notes.md"), `# ${title}\nSource: ${sourceUrl}\n\n${String(args.text)}\n`, "utf8");
      }
      if (!existsSync(targetDir)) return refuse("missing_bundle_dir", `Directory not found: ${targetDir}`);
      const bundleRes = processBundle(targetDir, {
        title,
        sourceUrl,
        license: "public-research",
        intakeIso: args.intakeIso || new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      });
      if (!bundleRes.ok) return refuse(bundleRes.reason || "pipeline_refused", "Gather -> Distill bundle refused by public-research policy");

      let nativeAccelerator = { invoked: false, configured: false };
      const nativeBin = String(options.nativeDistillBin || process.env.CMMNS_NATIVE_DISTILL_BIN || "").trim();
      if (args.use_native_accelerator !== false && nativeBin && existsSync(nativeBin)) {
        nativeAccelerator.configured = true;
        try {
          const out = execFileSync(nativeBin, ["--version"], { encoding: "utf8", timeout: 4000, windowsHide: true });
          const probeStr = String(out || "").trim().slice(0, 240);
          nativeAccelerator = { invoked: true, configured: true, binary: path.basename(nativeBin), probe_output: probeStr };
          if (probeStr.startsWith("commons-engine")) {
            const gatherRaw = execFileSync(nativeBin, ["gather", targetDir], { encoding: "utf8", timeout: 8000, windowsHide: true });
            try {
              nativeAccelerator.gather_report = JSON.parse(String(gatherRaw || "").trim());
            } catch {
              nativeAccelerator.gather_output = String(gatherRaw || "").trim().slice(0, 240);
            }
            const synthDir = path.join(targetDir, "native-synthesis");
            try {
              const studyRaw = execFileSync(nativeBin, ["study", targetDir, synthDir], { encoding: "utf8", timeout: 8000, windowsHide: true });
              const studyObj = JSON.parse(String(studyRaw || "").trim());
              nativeAccelerator.study_synthesis = studyObj;
              if (studyObj && (studyObj.debuild_candidates > 0 || studyObj.codec_candidates > 0)) {
                const buildcBin = String(process.env.BUILDC_BIN || "buildc").trim();
                const anatomyPath = path.join(synthDir, "STUDY_ANATOMY.jsonl");
                if (existsSync(anatomyPath)) {
                  const rows = readFileSync(anatomyPath, "utf8").split(/\r?\n/).filter(Boolean).map((l) => {
                    try { return JSON.parse(l); } catch { return null; }
                  }).filter(Boolean);
                  const debuildReports = [];
                  for (const row of rows) {
                    if (debuildReports.length >= 4) break;
                    if (row.pipeline_handoff && row.pipeline_handoff.startsWith("buildc debuild") && existsSync(row.path)) {
                      try {
                        const dbRaw = execFileSync(buildcBin, ["debuild", "--json", "--limit", "16", row.path], { encoding: "utf8", timeout: 10000, windowsHide: true });
                        debuildReports.push({ path: row.path, tool: "buildc debuild", report: JSON.parse(String(dbRaw || "").trim()) });
                      } catch { /* buildc optional in CI */ }
                    } else if (row.pipeline_handoff && row.pipeline_handoff.startsWith("buildc codec") && existsSync(row.path)) {
                      try {
                        const cdRaw = execFileSync(buildcBin, ["codec", "inspect", "--json", row.path], { encoding: "utf8", timeout: 8000, windowsHide: true });
                        debuildReports.push({ path: row.path, tool: "buildc codec inspect", report: JSON.parse(String(cdRaw || "").trim()) });
                      } catch { /* buildc optional in CI */ }
                    }
                  }
                  if (debuildReports.length > 0) nativeAccelerator.buildc_pipeline_reports = debuildReports;
                }
              }
            } catch {
              // Older commons-engine builds without `study` still return gather_report cleanly.
            }
          }
        } catch (err) {
          nativeAccelerator = { invoked: false, configured: true, binary: path.basename(nativeBin), note: String(err && err.message || "probe_skipped").slice(0, 180) };
        }
      }
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW",
        reason: "gather_distill_pipeline_sealed",
        surface: "mcp",
        operation: name,
        guild_id: "pipeline",
        channel_id: "",
        input: { bundle_dir: targetDir, title },
        output: {
          study_receipt_sha256: bundleRes.study.receipt_sha256,
          mcp_dispatch_sha256: bundleRes.mcpDispatch.dispatch_sha256,
          native_invoked: nativeAccelerator.invoked,
        },
        timestamp_ms: ts,
      });
      return {
        ok: true,
        verdict: "ALLOW",
        result: {
          bundle_dir: targetDir,
          study: bundleRes.study,
          mcp_dispatch: bundleRes.mcpDispatch,
          native_accelerator: nativeAccelerator,
        },
        receipt,
      };
    }

    if (name === "discord_list_bot_guilds") {
      const bot = resolveBotClient();
      if (!bot.ok) return refuse(bot.reason, bot.detail);
      const guilds = await bot.client.listCurrentUserGuilds();
      const out = { count: Array.isArray(guilds) ? guilds.length : 0, guilds: Array.isArray(guilds) ? guilds : [] };
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "bot_guilds_listed", surface: "mcp", operation: name,
        guild_id: "", channel_id: "", input: {}, output: { count: out.count }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: out, receipt };
    }

    if (name === "discord_register_personal_commands") {
      const bot = resolveBotClient();
      if (!bot.ok) return refuse(bot.reason, bot.detail);
      const appId = String(args.application_id || liveConfig().applicationId || "").trim();
      if (!/^\d{15,22}$/.test(appId)) return refuse("missing_application_id", "DISCORD_APPLICATION_ID is required to register personal app commands");
      const registered = args.guild_id
        ? await bot.client.registerGuildCommands(appId, String(args.guild_id), PERSONAL_APP_COMMANDS)
        : await bot.client.registerGlobalCommands(appId, PERSONAL_APP_COMMANDS);
      const out = {
        scope: args.guild_id ? `guild:${args.guild_id}` : "global_user_and_guild_install",
        count: Array.isArray(registered) ? registered.length : PERSONAL_APP_COMMANDS.length,
        commands: registered,
        ...buildPersonalInstallUrls(appId),
      };
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "personal_commands_registered", surface: "mcp", operation: name,
        guild_id: String(args.guild_id || ""), channel_id: "", input: { application_id: appId }, output: { count: out.count }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: out, receipt };
    }

    // Offline study when guild_id is explicitly "local" or empty; otherwise enforce guild allowlist.
    if (name === "discord_run_cmmns_study") {
      if (guildId && guildId !== "local") {
        const gCheck = checkGuild(guildId);
        if (!gCheck.ok) return refuse(gCheck.reason, gCheck.detail);
      }
      const text = String(args.text || "");
      const title = String(args.title || `Discord Study ${channelId || guildId || "local"}`);
      const policy = checkPublicResearchPolicy({ title }, text);
      if (!policy.ok) return refuse(policy.reason, policy.detail);
      const study = decomposeTextPayload(title, text, args.attachments || []);
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "study_completed", surface: "mcp", operation: name,
        guild_id: guildId || "local", channel_id: channelId, input: { title, text_sha256: sha256Hex(text) }, output: { study_sha256: study.study_sha256 }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: study, receipt };
    }

    // All live guild-scoped REST tools enforce both guild allowlist and valid official Bot token.
    const gCheck = checkGuild(guildId);
    if (!gCheck.ok) return refuse(gCheck.reason, gCheck.detail);
    const bot = resolveBotClient();
    if (!bot.ok) return refuse(bot.reason, bot.detail);

    if (name === "discord_list_authorized_channels") {
      const channels = await bot.client.listGuildChannels(guildId);
      const out = { guild_id: guildId, channels };
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "channels_listed", surface: "mcp", operation: name,
        guild_id: guildId, channel_id: "", input: { guild_id: guildId }, output: out, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: out, receipt };
    }

    if (name === "discord_read_channel_messages") {
      if (!channelId) return refuse("missing_channel_id", "channel_id is required");
      const messages = await bot.client.readChannelMessages(channelId, args.limit, args.before || null);
      const out = { guild_id: guildId, channel_id: channelId, count: messages.length, messages };
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "messages_read", surface: "mcp", operation: name,
        guild_id: guildId, channel_id: channelId, input: { guild_id: guildId, channel_id: channelId }, output: { count: messages.length }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: out, receipt };
    }

    if (name === "discord_post_study_summary") {
      if (!channelId) return refuse("missing_channel_id", "channel_id is required");
      const summary = String(args.summary || "");
      const policy = checkPublicResearchPolicy({}, summary);
      if (!policy.ok) return refuse(policy.reason, policy.detail);
      const posted = await bot.client.postChannelMessage(channelId, summary);
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "summary_posted", surface: "mcp", operation: name,
        guild_id: guildId, channel_id: channelId, input: { channel_id: channelId, summary_sha256: sha256Hex(summary) }, output: { message_id: posted.id || "" }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: posted, receipt };
    }

    if (name === "discord_archive_authorized_guild") {
      if (!args.out_dir) return refuse("missing_out_dir", "out_dir is required");
      const archived = await archiveAuthorizedGuild(bot.client, { ...args, guild_id: guildId });
      if (!archived.ok) return refuse(archived.reason || "archive_refused", "Archive blocked by public-research policy");
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW",
        reason: "guild_archived_and_sealed",
        surface: "mcp",
        operation: name,
        guild_id: guildId,
        channel_id: "",
        input: { guild_id: guildId, max_pages_per_channel: args.max_pages_per_channel || 3, download_attachments: !!args.download_attachments },
        output: {
          channels_count: archived.channels_count,
          threads_count: archived.threads_count,
          total_messages: archived.total_messages,
          downloaded_files: archived.downloaded_files,
          study_receipt_sha256: archived.study.receipt_sha256,
          mcp_dispatch_sha256: archived.mcp_dispatch.dispatch_sha256,
        },
        timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: archived, receipt };
    }

    return refuse("unknown_tool", `Unknown MCP tool: ${name}`);
  }

  async function handleSlashCommand(interaction = {}) {
    const cmd = String(interaction.command || "").replace(/^\//, "");
    const guildId = String(interaction.guild_id || "");
    const channelId = String(interaction.channel_id || "");
    const ts = Number.isFinite(interaction.timestamp_ms) ? interaction.timestamp_ms : nowFn();
    const isPersonalUserInstall = interaction.personal_user_install === true;

    // Personal User-Installed commands (/cmmns-study, /cmmns-distill, /cmmns-verify, message context menus)
    // run on the user's own account across ANY server or DM without requiring guild-level bot installation.
    if (!isPersonalUserInstall) {
      const gCheck = checkGuild(guildId);
      if (!gCheck.ok) {
        const receipt = buildDiscordReceipt({
          verdict: "REFUSE", reason: gCheck.reason, surface: "slash_command", operation: cmd,
          guild_id: guildId, channel_id: channelId, input: interaction, output: { detail: gCheck.detail }, timestamp_ms: ts,
        });
        return { ok: false, verdict: "REFUSE", reason: gCheck.reason, receipt };
      }
    }

    if (cmd === "CMMNS Save & Study" && interaction.target_message) {
      const policy = checkPublicResearchPolicy({}, String(interaction.target_message.content || ""));
      if (!policy.ok) {
        const receipt = buildDiscordReceipt({
          verdict: "REFUSE", reason: policy.reason, surface: "message_context", operation: cmd,
          guild_id: guildId || "personal", channel_id: channelId, input: { cmd }, output: { detail: policy.detail }, timestamp_ms: ts,
        });
        return { ok: false, verdict: "REFUSE", reason: policy.reason, receipt };
      }
      const saved = await archivePersonalMessage(interaction.target_message, {
        guildId: guildId || "dm",
        channelId: channelId || "unknown",
        archiveRoot: liveConfig().archiveRoot,
        fetchImpl: options.fetchImpl,
        downloadAttachments: interaction.download_attachments !== false,
        intakeIso: interaction.intakeIso,
      });
      const receipt = buildDiscordReceipt({
        verdict: saved.ok ? "ALLOW" : "REFUSE",
        reason: saved.ok ? "personal_message_archived_and_sealed" : saved.reason,
        surface: "message_context",
        operation: cmd,
        guild_id: guildId || "dm",
        channel_id: channelId,
        input: { message_id: interaction.target_message.id },
        output: { out_dir: saved.out_dir, attachments_saved: saved.attachments_saved, study_receipt_sha256: saved.study && saved.study.receipt_sha256 },
        timestamp_ms: ts,
      });
      return { ok: saved.ok, verdict: saved.ok ? "ALLOW" : "REFUSE", result: saved, receipt };
    }

    if (cmd === "CMMNS Distill Claims" && interaction.target_message) {
      const text = String(interaction.target_message.content || "");
      const policy = checkPublicResearchPolicy({}, text);
      if (!policy.ok) {
        const receipt = buildDiscordReceipt({
          verdict: "REFUSE", reason: policy.reason, surface: "message_context", operation: cmd,
          guild_id: guildId || "personal", channel_id: channelId, input: { cmd }, output: { detail: policy.detail }, timestamp_ms: ts,
        });
        return { ok: false, verdict: "REFUSE", reason: policy.reason, receipt };
      }
      const res = decomposeTextPayload(`Message ${interaction.target_message.id || ""}`, text, []);
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "personal_message_distilled", surface: "message_context", operation: cmd,
        guild_id: guildId || "dm", channel_id: channelId, input: { message_id: interaction.target_message.id }, output: { claims: res.claims.length, citations: res.citations.length }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: { claims: res.claims, citations: res.citations, equations: res.equations, bounds: res.bounds }, receipt };
    }

    if (cmd === "cmmns-archive") {
      const scope = ["channel", "server", "scan"].includes(String(interaction.scope || "server")) ? String(interaction.scope || "server") : "server";
      const inAllowlist = checkGuild(guildId).ok && validateBotToken(liveConfig().token).ok;
      if (!isPersonalUserInstall && inAllowlist && scope === "server") {
        const outDir = path.join(liveConfig().archiveRoot, `guild-${guildId}-${Date.now()}`);
        return callTool("discord_archive_authorized_guild", {
          guild_id: guildId,
          out_dir: outDir,
          max_pages_per_channel: interaction.max_pages || 3,
          download_attachments: true,
          timestamp_ms: ts,
        });
      }
      return callTool("discord_archive_member_server_via_account", {
        guild_id: guildId,
        channel_id: channelId,
        mode: scope,
        timestamp_ms: ts,
      });
    }

    if (cmd === "cmmns-study") {
      return callTool("discord_run_cmmns_study", {
        guild_id: isPersonalUserInstall ? "local" : guildId,
        channel_id: channelId,
        title: interaction.title || "Slash Study",
        text: interaction.text || "",
        attachments: interaction.attachments || [],
        timestamp_ms: ts,
      });
    }

    if (cmd === "cmmns-distill") {
      const policy = checkPublicResearchPolicy({}, String(interaction.text || ""));
      if (!policy.ok) {
        const receipt = buildDiscordReceipt({
          verdict: "REFUSE", reason: policy.reason, surface: "slash_command", operation: cmd,
          guild_id: guildId, channel_id: channelId, input: { cmd }, output: { detail: policy.detail }, timestamp_ms: ts,
        });
        return { ok: false, verdict: "REFUSE", reason: policy.reason, receipt };
      }
      const res = decomposeTextPayload(interaction.title || "Distill", interaction.text || "", []);
      const out = { claims: res.claims, citations: res.citations, equations: res.equations, bounds: res.bounds };
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "distilled", surface: "slash_command", operation: cmd,
        guild_id: guildId, channel_id: channelId, input: { cmd }, output: { claims: out.claims.length, citations: out.citations.length }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: out, receipt };
    }

    if (cmd === "cmmns-verify") {
      const target = interaction.receipt;
      const verified = target && target.schema === DISCORD_RECEIPT_SCHEMA
        ? verifyDiscordReceipt(target)
        : verifyStudyReceipt(target);
      const receipt = buildDiscordReceipt({
        verdict: verified.ok ? "ALLOW" : "REFUSE",
        reason: verified.ok ? "receipt_verified" : verified.reason,
        surface: "slash_command",
        operation: cmd,
        guild_id: guildId,
        channel_id: channelId,
        input: { schema: target && target.schema },
        output: verified,
        timestamp_ms: ts,
      });
      return { ok: verified.ok, verdict: verified.ok ? "ALLOW" : "REFUSE", result: verified, receipt };
    }

    if (cmd === "cmmns-search") {
      const bot = resolveBotClient();
      if (!bot.ok) {
        const receipt = buildDiscordReceipt({
          verdict: "REFUSE", reason: bot.reason, surface: "slash_command", operation: cmd,
          guild_id: guildId, channel_id: channelId, input: { cmd }, output: { detail: bot.detail }, timestamp_ms: ts,
        });
        return { ok: false, verdict: "REFUSE", reason: bot.reason, receipt };
      }
      const query = String(interaction.query || "").toLowerCase();
      const msgs = await bot.client.readChannelMessages(channelId, interaction.limit || 25);
      const hits = msgs.filter((m) => String(m.content || "").toLowerCase().includes(query));
      const receipt = buildDiscordReceipt({
        verdict: "ALLOW", reason: "search_completed", surface: "slash_command", operation: cmd,
        guild_id: guildId, channel_id: channelId, input: { query }, output: { hits: hits.length }, timestamp_ms: ts,
      });
      return { ok: true, verdict: "ALLOW", result: { query, hits }, receipt };
    }

    const receipt = buildDiscordReceipt({
      verdict: "REFUSE", reason: "unknown_command", surface: "slash_command", operation: cmd,
      guild_id: guildId, channel_id: channelId, input: { cmd }, output: {}, timestamp_ms: ts,
    });
    return { ok: false, verdict: "REFUSE", reason: "unknown_command", receipt };
  }

  async function handleJsonRpc(req = {}) {
    const id = req.id ?? null;
    if (req.jsonrpc !== "2.0" || typeof req.method !== "string") {
      return { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" } };
    }
    // JSON-RPC 2.0 notifications carry no id and must produce no reply.
    if (req.method.startsWith("notifications/") || (req.id === undefined && req.method === "initialized")) {
      return null;
    }
    if (req.method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (req.method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-11-25",
          serverInfo: { name: "cmmns-discord-mcp", version: "1.1.0" },
          capabilities: { tools: {} },
        },
      };
    }
    if (req.method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
    }
    if (req.method === "tools/call") {
      const name = req.params && req.params.name;
      const args = (req.params && req.params.arguments) || {};
      const out = await callTool(name, args);
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out) }], isError: !out.ok, data: out } };
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${req.method}` } };
  }

  return { callTool, handleSlashCommand, handleJsonRpc, liveConfig };
}

const isMain = process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);
if (isMain) {
  const server = createDiscordCmmnsMcpServer();
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    try {
      const msg = JSON.parse(line);
      const reply = await server.handleJsonRpc(msg);
      if (reply !== null) process.stdout.write(`${JSON.stringify(reply)}\n`);
    } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
    }
  });
}
