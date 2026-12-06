// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// Offline tests for official Discord Personal App (User-Installed integration_types [0, 1]) +
// Guild Bot + JSON-RPC 2.0 MCP Server (mcp/discord-cmmns-mcp.mjs & mcp/discord-personal-app.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DISCORD_RECEIPT_SCHEMA,
  PERSONAL_APP_COMMANDS,
  createDiscordBotClient,
  createDiscordCmmnsMcpServer,
  validateBotAuthorizationHeader,
  validateBotToken,
  verifyDiscordReceipt,
} from "../mcp/discord-cmmns-mcp.mjs";
import {
  dispatchDiscordInteraction,
  verifyDiscordSignature,
} from "../mcp/discord-personal-app.mjs";
import { createCmmnsRelay } from "../relay/cmmns-relay.mjs";
import { verifyBundleSeals } from "../pipeline/auto-study-hook.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(path.join(ROOT, "..", "mcp", "discord-cmmns-mcp.mjs"), "utf8");
const RUNNER_SRC = readFileSync(path.join(ROOT, "..", "mcp", "discord-personal-app.mjs"), "utf8");

function makeMockFetch() {
  const calls = [];
  let rateLimitOnce = true;
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method, auth: init.headers?.Authorization, body: init.body });
    if (rateLimitOnce && url.includes("/channels/ch-1/messages") && init.method === "GET") {
      rateLimitOnce = false;
      return { ok: false, status: 429, json: async () => ({ retry_after: 0.001 }) };
    }
    if (url.includes("/users/@me/guilds")) {
      return { ok: true, status: 200, json: async () => [{ id: "guild-ok", name: "Research Guild" }] };
    }
    if (url.includes("/applications/123456789012345678/commands") && init.method === "PUT") {
      return { ok: true, status: 200, json: async () => JSON.parse(init.body) };
    }
    if (url.includes("/guilds/guild-ok/channels")) {
      return { ok: true, status: 200, json: async () => [{ id: "ch-1", name: "research-intake", type: 0 }, { id: "cat-1", name: "Category", type: 4 }] };
    }
    if (url.includes("/guilds/guild-ok/threads/active")) {
      return { ok: true, status: 200, json: async () => ({ threads: [{ id: "th-1", name: "gpu-kernels", type: 11 }] }) };
    }
    if (url.includes("/channels/ch-1/messages") && init.method === "GET") {
      if (url.includes("before=m-2")) {
        return { ok: true, status: 200, json: async () => [{ id: "m-0", content: "Finding: BuildLang WGSL shader passed 560/560 certs." }] };
      }
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: "m-1", content: "Claim: LoomFormer arXiv:2611.30634 boosts active heads from 22.9% to 74.4%.", attachments: [{ filename: "diagram.png", url: "https://cdn.example/diagram.png", size: 1024, content_type: "image/png" }] },
          { id: "m-2", content: "Unrelated chat message" },
        ],
      };
    }
    if (url.includes("/channels/th-1/messages") && init.method === "GET") {
      return { ok: true, status: 200, json: async () => [{ id: "t-1", content: "Result: Superframe 3DGS ran in 10s (arXiv:2611.27962)." }] };
    }
    if (url.includes("/channels/ch-1/messages") && init.method === "POST") {
      return { ok: true, status: 200, json: async () => ({ id: "m-posted-1", ok: true }) };
    }
    if (url.startsWith("https://cdn.example/")) {
      return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer };
    }
    return { ok: false, status: 404, json: async () => ({ message: "not found" }) };
  };
  return { fetchImpl, calls };
}

test("discord-cmmns-mcp enforces official Bot token prefix and rejects self-bot/user tokens", () => {
  assert.match(SRC, /SPDX-License-Identifier:\s*AGPL-3\.0-only/);
  assert.doesNotMatch(SRC, /[\u2013\u2014]/);
  assert.match(RUNNER_SRC, /SPDX-License-Identifier:\s*AGPL-3\.0-only/);
  assert.doesNotMatch(RUNNER_SRC, /[\u2013\u2014]/);
  assert.equal(validateBotToken("").ok, false);
  assert.equal(validateBotToken("mfa.user-selfbot-token-1234567890").reason, "self_bot_token_refused");
  assert.equal(validateBotToken("Bearer oauth-user-token-1234567890").reason, "self_bot_token_refused");
  assert.equal(validateBotAuthorizationHeader("raw-user-token").reason, "self_bot_token_refused");
  assert.equal(validateBotToken("official_bot_token_1234567890").ok, true);
  assert.equal(validateBotToken("official_bot_token_1234567890").header, "Bot official_bot_token_1234567890");
  assert.throws(() => createDiscordBotClient({ token: "mfa.evil-selfbot-token" }), /self_bot_token_refused/);
});

test("MCP server boots lazily without a token, exposes 9 schema-valid tools, and handles notifications/initialized", async () => {
  const tmpCfg = path.join(os.tmpdir(), `cmmns-missing-${Date.now()}.json`);
  const server = createDiscordCmmnsMcpServer({ configPath: tmpCfg, token: "" });

  const initRes = await server.handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(initRes.result.serverInfo.name, "cmmns-discord-mcp");
  const notif = await server.handleJsonRpc({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(notif, null, "notifications must return null (no stdout reply)");
  const ping = await server.handleJsonRpc({ jsonrpc: "2.0", id: 2, method: "ping" });
  assert.deepEqual(ping.result, {});

  const listRes = await server.handleJsonRpc({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  assert.equal(listRes.result.tools.length, 16);
  for (const t of listRes.result.tools) {
    assert.equal(t.inputSchema && t.inputSchema.type, "object", `${t.name} must expose JSON Schema inputSchema`);
  }

  const statusRes = await server.callTool("discord_setup_status", {});
  assert.equal(statusRes.ok, true);
  assert.equal(statusRes.result.mode, "official_personal_user_install_and_guild_bot");
  assert.equal(statusRes.result.commands_ready.length, PERSONAL_APP_COMMANDS.length);
});

test("JSON-RPC MCP tools, rate-limit backoff, guild allowlist, personal commands, attachment download, and SHA-256 receipts pass", async () => {
  const { fetchImpl, calls } = makeMockFetch();
  const botClient = createDiscordBotClient({
    token: "official_bot_token_1234567890",
    fetchImpl,
    sleep: async () => {},
  });
  const server = createDiscordCmmnsMcpServer({
    guildAllowlist: ["guild-ok"],
    applicationId: "123456789012345678",
    botClient,
    fetchImpl,
    now: () => 1764295000000,
  });

  // 1. Fail-closed guild allowlist rejection
  const deniedGuild = await server.callTool("discord_list_authorized_channels", { guild_id: "guild-evil" });
  assert.equal(deniedGuild.ok, false);
  assert.equal(deniedGuild.reason, "guild_not_allowlisted");
  assert.equal(verifyDiscordReceipt(deniedGuild.receipt).ok, true);

  // 2. List joined guilds & register Personal User-Installed commands (integration_types [0,1], contexts [0,1,2])
  const guildsRes = await server.callTool("discord_list_bot_guilds", {});
  assert.equal(guildsRes.ok, true);
  assert.equal(guildsRes.result.count, 1);

  const regRes = await server.callTool("discord_register_personal_commands", {});
  assert.equal(regRes.ok, true);
  assert.equal(regRes.result.count, PERSONAL_APP_COMMANDS.length);
  assert.match(regRes.result.user_install_url, /integration_type=1&scope=applications\.commands/);

  // 3. Authorized channel list + read with 429 retry backoff
  const chRes = await server.callTool("discord_list_authorized_channels", { guild_id: "guild-ok" });
  assert.equal(chRes.ok, true);
  assert.equal(chRes.result.channels.length, 2);

  const msgRes = await server.callTool("discord_read_channel_messages", { guild_id: "guild-ok", channel_id: "ch-1" });
  assert.equal(msgRes.ok, true);
  assert.equal(msgRes.result.count, 2);
  assert.ok(calls.filter((c) => c.url.includes("discord.com/api")).every((c) => c.auth === "Bot official_bot_token_1234567890"), "Every Discord API request must use official Bot prefix");

  // 4. All 4 slash commands (/cmmns-study, /cmmns-distill, /cmmns-verify, /cmmns-search)
  const studyCmd = await server.handleSlashCommand({
    command: "/cmmns-study",
    guild_id: "guild-ok",
    channel_id: "ch-1",
    title: "Discord Research Drop",
    text: "Claim: BuildLang GPU WGSL kernel hit 457x speedup (arXiv:2611.30634).\n$E = mc^2$",
    attachments: [{ name: "kernel.wasm", bytes: Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]) }],
  });
  assert.equal(studyCmd.ok, true);
  assert.equal(studyCmd.result.media_inventory[0].layer0.format, "wasm");
  assert.equal(studyCmd.result.media_inventory[0].layer0.executed, false);
  assert.equal(studyCmd.receipt.schema, DISCORD_RECEIPT_SCHEMA);

  const distillCmd = await server.handleSlashCommand({
    command: "/cmmns-distill",
    guild_id: "guild-ok",
    channel_id: "ch-1",
    text: "Finding: 98.8% agreement on arXiv:2611.30634.",
  });
  assert.equal(distillCmd.ok, true);
  assert.equal(distillCmd.result.citations[0], "arXiv:2611.30634");

  const verifyCmd = await server.handleSlashCommand({
    command: "/cmmns-verify",
    guild_id: "guild-ok",
    channel_id: "ch-1",
    receipt: studyCmd.receipt,
  });
  assert.equal(verifyCmd.ok, true);
  assert.equal(verifyCmd.result.ok, true);

  const searchCmd = await server.handleSlashCommand({
    command: "/cmmns-search",
    guild_id: "guild-ok",
    channel_id: "ch-1",
    query: "loomformer",
  });
  assert.equal(searchCmd.ok, true);
  assert.equal(searchCmd.result.hits.length, 1);

  // 5. Post study summary via JSON-RPC tools/call + receipt tamper control
  const postRpc = await server.handleJsonRpc({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: {
      name: "discord_post_study_summary",
      arguments: { guild_id: "guild-ok", channel_id: "ch-1", summary: `Study sealed: ${studyCmd.receipt.receipt_sha256}` },
    },
  });
  assert.equal(postRpc.result.isError, false);
  assert.equal(postRpc.result.data.result.id, "m-posted-1");

  const tampered = { ...studyCmd.receipt, guild_id: "guild-forged" };
  assert.equal(verifyDiscordReceipt(tampered).ok, false);

  // 6. discord_archive_authorized_guild with attachment download, category skip, threads, and Study sealing
  const outDir = mkdtempSync(path.join(os.tmpdir(), "cmmns-discord-archive-"));
  try {
    const deniedArchive = await server.callTool("discord_archive_authorized_guild", { guild_id: "guild-evil", out_dir: outDir });
    assert.equal(deniedArchive.ok, false);
    assert.equal(deniedArchive.reason, "guild_not_allowlisted");

    const arch = await server.callTool("discord_archive_authorized_guild", {
      guild_id: "guild-ok",
      out_dir: outDir,
      page_size: 2,
      max_pages_per_channel: 3,
      download_attachments: true,
      intakeIso: "2026-12-06T00:45:00Z",
    });
    assert.equal(arch.ok, true);
    assert.equal(arch.verdict, "ALLOW");
    assert.equal(arch.result.channels_count, 1, "category channel type 4 must be skipped");
    assert.equal(arch.result.threads_count, 1);
    assert.equal(arch.result.total_messages, 4);
    assert.equal(arch.result.attachments_count, 1);
    assert.equal(arch.result.downloaded_files, 1);
    assert.equal(existsSync(path.join(outDir, "attachments", "images", "m-1_diagram.png")), true);
    assert.equal(verifyBundleSeals(outDir).ok, true);
    assert.equal(verifyDiscordReceipt(arch.receipt).ok, true);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

test("Personal User-Installed App Ed25519 signature check and right-click Save & Study work across any server", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const rawPubHex = spkiDer.subarray(spkiDer.length - 32).toString("hex");
  const body = Buffer.from(JSON.stringify({ type: 1 }), "utf8");
  const ts = "1764295000";
  const sigHex = cryptoSign(null, Buffer.concat([Buffer.from(ts, "utf8"), body]), privateKey).toString("hex");

  assert.equal(verifyDiscordSignature(body, sigHex, ts, rawPubHex), true);
  assert.equal(verifyDiscordSignature(Buffer.from('{"type":2}'), sigHex, ts, rawPubHex), false, "tampered body must fail Ed25519 verification");
  assert.equal(verifyDiscordSignature(body, "00".repeat(64), ts, "00".repeat(32)), false, "low-order all-zero Ed25519 identity point must fail closed");
  assert.equal(verifyDiscordSignature(body, "00".repeat(64), ts, rawPubHex), false, "all-zero signature must fail closed");

  const { fetchImpl } = makeMockFetch();
  const archiveRoot = mkdtempSync(path.join(os.tmpdir(), "cmmns-personal-app-"));
  try {
    const server = createDiscordCmmnsMcpServer({ archiveRoot, fetchImpl, publicKey: rawPubHex });
    // Right-click "CMMNS Save & Study" in an arbitrary server where the bot is NOT guild-installed
    const reply = await dispatchDiscordInteraction({
      type: 2,
      guild_id: "any-server-999888777",
      channel_id: "any-channel-555",
      user: { id: "owner-1" },
      data: {
        name: "CMMNS Save & Study",
        type: 3,
        target_id: "msg-777",
        resolved: {
          messages: {
            "msg-777": {
              id: "msg-777",
              author: { username: "annekharrington" },
              content: "Claim: Tri-channel reconstruction reduces drift by 3.9x on arXiv:2612.01234",
              attachments: [{ filename: "diagram.png", url: "https://cdn.example/diagram.png", content_type: "image/png" }],
            },
          },
        },
      },
    }, server);

    assert.equal(reply.type, 4);
    assert.equal(reply.data.flags, 64, "personal app replies must be ephemeral by default");
    assert.match(reply.data.content, /Saved message msg-777 to Study/);
    assert.match(reply.data.content, /Attachments downloaded: 1/);

    // Verify discord_ingest_local_archive ingests and seals a local Chrome extension capture folder offline
    const localDir = path.join(archiveRoot, "chrome-export");
    mkdirSync(localDir, { recursive: true });
    writeFileSync(path.join(localDir, "lighting_channel.md"), "# Lighting Channel\nClaim: 2.76x Fresnel RMSE reduction on arXiv:2612.01234\n", "utf8");
    const ing = await server.callTool("discord_ingest_local_archive", { archive_dir: localDir });
    assert.equal(ing.ok, true);
    assert.equal(verifyBundleSeals(localDir).ok, true);
  } finally {
    rmSync(archiveRoot, { recursive: true, force: true });
  }
});

test("Member-server bulk archiving dispatches via opt-in 127.0.0.1 account relay and official Discord Data Package imports & seals", async () => {
  // 1. Live 127.0.0.1 loopback relay + simulated opted-in Chrome extension Discord tab
  const relay = createCmmnsRelay({ host: "127.0.0.1", port: 0 });
  const addr = await relay.start();
  let ws;
  const tmp = mkdtempSync(path.join(os.tmpdir(), "cmmns-discord-member-"));
  try {
    await fetch(`${addr.url}/enable`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userApproved: true }),
    });
    ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws`);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    const received = [];
    ws.addEventListener("message", (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.type === "cmmns-relay-command") {
        received.push(m);
        ws.send(JSON.stringify({
          type: "cmmns-relay-result",
          id: m.id,
          ok: true,
          verdict: "ALLOW",
          action: m.action,
          detail: { started: true, mode: "server", channels_selected: 12 },
        }));
      }
    });

    const server = createDiscordCmmnsMcpServer({ relayUrl: addr.url, archiveRoot: tmp });
    // Refuse non-loopback relay override fail-closed
    const badRelay = await server.callTool("discord_archive_member_server_via_account", {
      guild_id: "999111222333444555",
      relay_url: "http://evil.example:19989",
    });
    assert.equal(badRelay.ok, false);
    assert.equal(badRelay.reason, "non_loopback_relay_refused");

    // Trigger bulk archive in a member server via /cmmns-archive Personal App interaction
    const reply = await dispatchDiscordInteraction({
      type: 2,
      guild_id: "999111222333444555",
      channel_id: "888777666555444333",
      user: { id: "member-1" },
      data: { name: "cmmns-archive", type: 1, options: [{ name: "scope", value: "server" }] },
    }, server);
    assert.equal(reply.type, 4);
    assert.equal(reply.data.flags, 64);
    assert.match(reply.data.content, /Dispatched server bulk archive for server 999111222333444555/);
    assert.equal(received.length, 1);
    assert.equal(received[0].action, "discord_archive_server");
    assert.equal(received[0].params.guild_id, "999111222333444555");

    // 2. Official Discord Account Data Package importer (JSON + CSV channels)
    const pkgDir = path.join(tmp, "package");
    const outDir = path.join(tmp, "sealed-study");
    mkdirSync(path.join(pkgDir, "servers"), { recursive: true });
    mkdirSync(path.join(pkgDir, "messages", "c100"), { recursive: true });
    mkdirSync(path.join(pkgDir, "messages", "c200"), { recursive: true });
    writeFileSync(path.join(pkgDir, "servers", "index.json"), JSON.stringify({ "555": "Graphics Research" }));
    writeFileSync(path.join(pkgDir, "messages", "index.json"), JSON.stringify({ "100": "lighting", "200": "shaders" }));
    writeFileSync(path.join(pkgDir, "messages", "c100", "channel.json"), JSON.stringify({ id: "100", name: "lighting", guild: { id: "555", name: "Graphics Research" } }));
    writeFileSync(path.join(pkgDir, "messages", "c100", "messages.json"), JSON.stringify([
      { ID: "1", Timestamp: "2026-12-01 10:00:00", Contents: "Claim: 3.66x MAE reduction on arXiv:2612.01234", Attachments: "https://cdn.discordapp.com/attachments/100/1/render.png" },
    ]));
    writeFileSync(path.join(pkgDir, "messages", "c200", "channel.json"), JSON.stringify({ id: "200", name: "shaders", guild: { id: "555", name: "Graphics Research" } }));
    writeFileSync(path.join(pkgDir, "messages", "c200", "messages.csv"), "ID,Timestamp,Contents,Attachments\n2,2026-12-02 12:00:00,\"Result: 25.44x speedup in BuildLang\",https://cdn.discordapp.com/attachments/200/2/kernel.glb\n");

    const imp = await server.callTool("discord_import_data_package", {
      package_dir: pkgDir,
      out_dir: outDir,
      server_query: "graphics",
      intakeIso: "2026-12-06T00:55:00Z",
    });
    assert.equal(imp.ok, true);
    assert.equal(imp.result.channels_count, 2);
    assert.equal(imp.result.total_messages, 2);
    assert.equal(imp.result.attachments_count, 2);
    assert.equal(verifyBundleSeals(outDir).ok, true);
    assert.equal(verifyDiscordReceipt(imp.receipt).ok, true);

    // 3. Universal all-website relay & Commons -> Gather -> Distill MCP tools
    const statusRes = await server.callTool("cmmns_relay_status", {});
    assert.equal(statusRes.ok, true);
    assert.equal(statusRes.result.status.state, "ready");
    assert.equal(verifyDiscordReceipt(statusRes.receipt).ok, true);

    // Fail-closed sensitive-origin refusal on login/payment URLs
    const sensitiveRefused = await server.callTool("cmmns_any_page_download_all", { url: "https://login.example.org/oauth2/authorize" });
    assert.equal(sensitiveRefused.ok, false);
    assert.equal(sensitiveRefused.reason, "sensitive_origin_refused");

    // Non-loopback relay override refused fail-closed
    const badWebRelay = await server.callTool("cmmns_any_page_provenance_audit", { url: "https://research.example.org/post", relay_url: "http://evil.example:19989" });
    assert.equal(badWebRelay.ok, false);
    assert.equal(badWebRelay.reason, "non_loopback_relay_refused");

    // Universal any-page Download All + Gather -> Distill + Provenance Audit via loopback relay
    const webDl = await server.callTool("cmmns_any_page_download_all", { url: "https://research.example.org/paper", dry_run_scan_only: true });
    assert.equal(webDl.ok, true);
    assert.equal(webDl.result.action, "web_scan_media");

    const gatherOut = path.join(tmp, "web-gather-sealed");
    const webGather = await server.callTool("cmmns_any_page_gather_distill", {
      url: "https://research.example.org/paper",
      out_dir: gatherOut,
      intakeIso: "2026-12-06T01:30:00Z",
    });
    assert.equal(webGather.ok, true);
    assert.equal(webGather.result.action, "web_gather_distill");
    assert.equal(webGather.result.sealed_bundle.ok, true);
    assert.equal(verifyBundleSeals(gatherOut).ok, true);

    const webAudit = await server.callTool("cmmns_any_page_provenance_audit", { url: "https://research.example.org/paper" });
    assert.equal(webAudit.ok, true);
    assert.equal(webAudit.result.action, "web_provenance_audit");

    // Offline deterministic Commons -> Gather -> Distill pipeline tool
    const pipeOut = path.join(tmp, "pipeline-study");
    const pipeRes = await server.callTool("cmmns_run_gather_distill_pipeline", {
      out_dir: pipeOut,
      title: "Universal Pipeline Study",
      source_url: "https://research.example.org/paper",
      text: "Claim: BuildLang shader kernel delivers 14.8x throughput on arXiv:2612.04421.\n$R = F_0 + (1 - F_0)(1 - \\cos\\theta)^5$",
      use_native_accelerator: false,
      intakeIso: "2026-12-06T01:31:00Z",
    });
    assert.equal(pipeRes.ok, true);
    assert.equal(verifyBundleSeals(pipeOut).ok, true);
    assert.equal(verifyDiscordReceipt(pipeRes.receipt).ok, true);
  } finally {
    if (ws) try { ws.close(); } catch { /* ignore */ }
    await relay.stop();
    rmSync(tmp, { recursive: true, force: true });
  }
});
