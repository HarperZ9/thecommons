#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// Official Discord Personal App (User-Installed integration_types [0, 1]) + Guild Bot Runner.
// Pure Node 22+ stdlib ESM (zero external dependencies).
// - Serves POST /interactions with strict Ed25519 signature verification (DISCORD_PUBLIC_KEY)
//   so right-click Apps ("CMMNS Save & Study", "CMMNS Distill Claims") and slash commands
//   (/cmmns-study, /cmmns-distill, /cmmns-verify, /cmmns-search) work inside the running Discord
//   desktop/web/mobile app in EVERY server you are in, every DM, and every group DM.
// - Replies ephemerally (flags: 64) by default so only you see capture receipts.
// - Optional --gateway flag also connects to Discord Gateway v10 WebSocket for guild-installed servers.

import { createPublicKey, verify as cryptoVerify } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PERSONAL_APP_COMMANDS,
  buildPersonalInstallUrls,
  createDiscordBotClient,
  createDiscordCmmnsMcpServer,
  defaultConfigPath,
  loadDiscordConfig,
  validateBotToken,
} from "./discord-cmmns-mcp.mjs";
import { DEFAULT_PORT as RELAY_PORT, createCmmnsRelay } from "../relay/cmmns-relay.mjs";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const EPHEMERAL_FLAG = 64;

const ED25519_LOW_ORDER_KEYS = new Set([
  "0000000000000000000000000000000000000000000000000000000000000000",
  "0100000000000000000000000000000000000000000000000000000000000000",
  "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
  "0000000000000000000000000000000000000000000000000000000000000080",
  "0100000000000000000000000000000000000000000000000000000000000080",
  "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
]);

export function verifyDiscordSignature(rawBody, signatureHex, timestamp, publicKeyHex) {
  if (!signatureHex || !timestamp || !publicKeyHex) return false;
  const sigLower = String(signatureHex).toLowerCase();
  const keyLower = String(publicKeyHex).toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(sigLower)) return false;
  if (!/^[0-9a-f]{64}$/.test(keyLower)) return false;
  // Reject all-zero or low-order Ed25519 identity points fail-closed.
  if (/^0+$/.test(sigLower) || ED25519_LOW_ORDER_KEYS.has(keyLower)) return false;
  try {
    const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ""), "utf8");
    const msg = Buffer.concat([Buffer.from(String(timestamp), "utf8"), bodyBuf]);
    const sig = Buffer.from(sigLower, "hex");
    const spki = Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(keyLower, "hex")]);
    const keyObj = createPublicKey({ key: spki, format: "der", type: "spki" });
    return cryptoVerify(null, msg, keyObj, sig);
  } catch {
    return false;
  }
}

export function extractOptionMap(data = {}) {
  const out = {};
  for (const opt of Array.isArray(data.options) ? data.options : []) {
    if (opt && opt.name) out[opt.name] = opt.value;
  }
  return out;
}

export async function dispatchDiscordInteraction(payload, mcpServer, opts = {}) {
  if (!payload || typeof payload !== "object") return { type: 4, data: { content: "Invalid interaction payload.", flags: EPHEMERAL_FLAG } };
  if (payload.type === 1) return { type: 1 }; // Official Discord PING verification handshake

  const cfg = mcpServer.liveConfig();
  const invokerId = String((payload.member && payload.member.user && payload.member.user.id) || (payload.user && payload.user.id) || "");
  if (cfg.ownerUserId && invokerId && invokerId !== cfg.ownerUserId) {
    return { type: 4, data: { content: "Refused: this personal CMMNS app is locked to its owner account.", flags: EPHEMERAL_FLAG } };
  }

  if (payload.type !== 2 || !payload.data) {
    return { type: 4, data: { content: "Unsupported interaction type.", flags: EPHEMERAL_FLAG } };
  }

  const data = payload.data;
  const cmdName = String(data.name || "");
  const guildId = String(payload.guild_id || "");
  const channelId = String(payload.channel_id || "");
  const optMap = extractOptionMap(data);
  const resolvedMsgs = data.resolved && data.resolved.messages ? data.resolved.messages : {};
  const targetMessage = data.target_id ? resolvedMsgs[data.target_id] || null : null;

  let parsedReceipt = null;
  if (cmdName === "cmmns-verify" && optMap.receipt_json) {
    try { parsedReceipt = JSON.parse(String(optMap.receipt_json)); } catch { parsedReceipt = null; }
  }

  const res = await mcpServer.handleSlashCommand({
    command: cmdName,
    guild_id: guildId,
    channel_id: channelId,
    personal_user_install: true,
    title: optMap.title || undefined,
    text: optMap.text || "",
    query: optMap.query || "",
    scope: optMap.scope || "server",
    max_pages: optMap.max_pages || 3,
    limit: optMap.limit || 25,
    receipt: parsedReceipt,
    target_message: targetMessage,
    download_attachments: opts.downloadAttachments !== false,
  });

  const lines = [];
  if (!res.ok) {
    lines.push(`CMMNS refused (${res.reason || "error"}).`);
    if (res.detail) lines.push(String(res.detail).slice(0, 300));
  } else if (cmdName === "cmmns-archive") {
    lines.push(`Dispatched ${res.result.mode || "server"} bulk archive for server ${guildId} through your opted-in local account session.`);
    lines.push(`Target: ${res.result.target_url || `https://discord.com/channels/${guildId}`}`);
    lines.push(`Receipt SHA-256: ${res.receipt.receipt_sha256.slice(0, 24)}`);
  } else if (cmdName === "CMMNS Save & Study") {
    lines.push(`Saved message ${targetMessage ? targetMessage.id : ""} to Study.`);
    lines.push(`Folder: ${res.result.out_dir}`);
    lines.push(`Attachments downloaded: ${res.result.attachments_saved}`);
    lines.push(`Study SHA-256: ${res.result.study.receipt_sha256.slice(0, 24)}`);
  } else if (cmdName === "CMMNS Distill Claims" || cmdName === "cmmns-distill") {
    lines.push(`Distilled ${res.result.claims.length} claims, ${res.result.citations.length} citations, ${res.result.equations.length} equations.`);
    for (const c of res.result.citations.slice(0, 6)) lines.push(`- ${c}`);
  } else if (cmdName === "cmmns-study") {
    lines.push(`Study sealed (${res.result.claims.length} claims, ${res.result.citations.length} citations).`);
    lines.push(`Study SHA-256: ${res.result.study_sha256.slice(0, 24)}`);
  } else if (cmdName === "cmmns-verify") {
    lines.push(`Receipt verification: ${res.result.ok ? "VERIFIED" : `FAILED (${res.result.reason})`}`);
  } else {
    lines.push(`Done (${res.receipt.reason}). Receipt: ${res.receipt.receipt_sha256.slice(0, 24)}`);
  }

  return {
    type: 4,
    data: {
      content: lines.join("\n").slice(0, 1900),
      flags: EPHEMERAL_FLAG,
    },
  };
}

export function createInteractionsServer(mcpServer, opts = {}) {
  const publicKeyHex = String(opts.publicKey || mcpServer.liveConfig().publicKey || "").trim();
  return http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      const cfg = mcpServer.liveConfig();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        service: "cmmns-discord-personal-app",
        has_public_key: /^[0-9a-f]{64}$/i.test(publicKeyHex || cfg.publicKey),
        has_bot_token: validateBotToken(cfg.token).ok,
      }));
      return;
    }
    if (req.method !== "POST" || (req.url !== "/interactions" && req.url !== "/")) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "not_found" }));
      return;
    }
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total <= 1024 * 1024) chunks.push(c);
    });
    req.on("end", async () => {
      const rawBody = Buffer.concat(chunks);
      const sig = req.headers["x-signature-ed25519"];
      const ts = req.headers["x-signature-timestamp"];
      const key = publicKeyHex || mcpServer.liveConfig().publicKey;
      if (!verifyDiscordSignature(rawBody, sig, ts, key)) {
        res.writeHead(401, { "Content-Type": "text/plain" });
        res.end("invalid request signature");
        return;
      }
      try {
        const payload = JSON.parse(rawBody.toString("utf8"));
        const reply = await dispatchDiscordInteraction(payload, mcpServer, opts);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(reply));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: String(err && err.message || err) }));
      }
    });
  });
}

export function startGuildGateway(mcpServer, { log = console.log } = {}) {
  const cfg = mcpServer.liveConfig();
  const tok = validateBotToken(cfg.token);
  if (!tok.ok) throw new Error(`${tok.reason}: ${tok.detail}`);
  const rawToken = tok.header.slice(4);
  if (typeof globalThis.WebSocket !== "function") throw new Error("Node 22+ native WebSocket is required");

  let seq = null;
  let hbTimer = null;
  const ws = new WebSocket("wss://gateway.discord.gg/?v=10&encoding=json");

  ws.addEventListener("message", async (ev) => {
    let msg;
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (msg.s != null) seq = msg.s;
    if (msg.op === 10 && msg.d && msg.d.heartbeat_interval) {
      clearInterval(hbTimer);
      hbTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 1, d: seq }));
      }, msg.d.heartbeat_interval);
      ws.send(JSON.stringify({
        op: 2,
        d: {
          token: rawToken,
          intents: (1 << 0) | (1 << 9) | (1 << 15), // GUILDS | GUILD_MESSAGES | MESSAGE_CONTENT
          properties: { os: process.platform, browser: "thecommons", device: "thecommons" },
        },
      }));
    } else if (msg.op === 0 && msg.t === "READY") {
      log(`[cmmns-discord] Gateway READY as ${msg.d && msg.d.user ? msg.d.user.username : "bot"} (${(msg.d && msg.d.guilds ? msg.d.guilds.length : 0)} guild(s))`);
    } else if (msg.op === 0 && msg.t === "INTERACTION_CREATE" && msg.d) {
      const reply = await dispatchDiscordInteraction(msg.d, mcpServer);
      await fetch(`https://discord.com/api/v10/interactions/${msg.d.id}/${msg.d.token}/callback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reply),
      }).catch(() => {});
    }
  });
  ws.addEventListener("close", (ev) => {
    clearInterval(hbTimer);
    log(`[cmmns-discord] Gateway closed (code ${ev.code})`);
  });
  return ws;
}

function parseCliArgs(argv) {
  const out = { cmd: argv[0] || "status", flags: {} };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) out.flags[key] = true;
      else { out.flags[key] = next; i++; }
    }
  }
  return out;
}

async function main() {
  const { cmd, flags } = parseCliArgs(process.argv.slice(2));
  const mcpServer = createDiscordCmmnsMcpServer();

  if (cmd === "status") {
    const res = await mcpServer.callTool("discord_setup_status", {});
    process.stdout.write(`${JSON.stringify(res.result, null, 2)}\n`);
    return;
  }

  if (cmd === "configure") {
    const cfgPath = flags.config || defaultConfigPath();
    const prev = loadDiscordConfig(cfgPath);
    const next = {
      application_id: String(flags["app-id"] || prev.applicationId || "").trim(),
      public_key: String(flags["public-key"] || prev.publicKey || "").trim(),
      bot_token: String(process.env.DISCORD_BOT_TOKEN || prev.token || "").trim(),
      owner_user_id: String(flags["owner-id"] || prev.ownerUserId || "").trim(),
      guild_allowlist: flags.guilds
        ? String(flags.guilds).split(",").map((s) => s.trim()).filter(Boolean)
        : prev.guildAllowlist,
      archive_root: String(flags["archive-root"] || prev.archiveRoot),
    };
    if (next.bot_token) {
      const v = validateBotToken(next.bot_token);
      if (!v.ok) { console.error(`Refused: ${v.reason}: ${v.detail}`); process.exit(2); }
    }
    mkdirSync(path.dirname(cfgPath), { recursive: true });
    writeFileSync(cfgPath, `${JSON.stringify(next, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    const urls = buildPersonalInstallUrls(next.application_id);
    process.stdout.write(`${JSON.stringify({ ok: true, config_path: cfgPath, has_bot_token: !!next.bot_token, has_public_key: /^[0-9a-f]{64}$/i.test(next.public_key), ...urls }, null, 2)}\n`);
    return;
  }

  if (cmd === "register-commands") {
    const res = await mcpServer.callTool("discord_register_personal_commands", {
      application_id: flags["app-id"] || undefined,
      guild_id: flags.guild || undefined,
    });
    process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    if (!res.ok) process.exit(1);
    return;
  }

  if (cmd === "serve") {
    const port = Number(flags.port) || 8787;
    const host = String(flags.host || "127.0.0.1");
    const srv = createInteractionsServer(mcpServer);
    srv.listen(port, host, () => {
      console.log(`[cmmns-discord] Personal App Interactions endpoint listening on http://${host}:${port}/interactions`);
      console.log(`[cmmns-discord] Expose over HTTPS via: tailscale funnel ${port}`);
    });
    if (flags.relay) {
      const relayPort = Number(flags["relay-port"]) || RELAY_PORT;
      const relay = createCmmnsRelay({ host: "127.0.0.1", port: relayPort });
      const addr = await relay.start();
      if (flags["enable-relay"]) {
        await fetch(`${addr.url}/enable`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userApproved: true }),
        }).catch(() => {});
      }
      console.log(`[cmmns-discord] Loopback Chrome Account Relay listening on ws://127.0.0.1:${addr.port}/ws (click 'MCP Relay: On' inside Chrome Discord drawer)`);
    }
    if (flags.gateway) startGuildGateway(mcpServer);
    return;
  }

  console.log("Usage: node mcp/discord-personal-app.mjs <status|configure|register-commands|serve> [--app-id ID] [--public-key HEX] [--owner-id UID] [--guilds ID1,ID2] [--port 8787] [--gateway]");
}

const isMain = process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);
if (isMain) main().catch((e) => { console.error(e.message || e); process.exit(1); });
