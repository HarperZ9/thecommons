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
  assert.equal(listRes.result.tools.length, 9);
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
