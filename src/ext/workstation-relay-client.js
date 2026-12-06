// SPDX-FileCopyrightText: 2026 Zain Dana Harper and the CMMNS contributors
// SPDX-License-Identifier: AGPL-3.0-only
//
// Opt-in localhost-only (127.0.0.1) Chrome relay client for the CMMNS extension service worker.
// Disabled by default until the user explicitly flips ON; enforces strict 127.0.0.1 WS endpoint
// and fail-closed human handoff on login, auth, CAPTCHA, payment, or password pages.
(() => {
  const STORAGE_KEY = "cmmns_workstation_relay_enabled";
  const DEFAULT_WS_URL = "ws://127.0.0.1:19989/ws";
  const SENSITIVE_HOST_RE = [
    /(^|[.-])(login|signin|sign-in|log-in|auth|oauth|sso|id|idp|identity|accounts?|okta|auth0)([.-]|$)/i,
    /(^|[.-])(captcha|recaptcha|hcaptcha|turnstile|arkoselabs|funcaptcha|challenges?)([.-]|$)/i,
    /(^|[.-])(pay|payments?|checkout|billing|stripe|paypal|adyen|braintree|square|bank|banking|wallet)([.-]|$)/i,
    /(^|[.-])(password|passwords|passwd|vault|1password|bitwarden|lastpass|dashlane|keepass|keychain)([.-]|$)/i,
  ];
  const SENSITIVE_PATH_RE = [
    /\/(login|log-in|signin|sign-in|signup|sign-up|register|auth|oauth|oauth2|oidc|sso|saml|mfa|2fa|totp|webauthn|passkey|session|logout)\b/i,
    /\/(captcha|recaptcha|hcaptcha|turnstile|challenge|verify-human|bot-check)\b/i,
    /\/(checkout|payment|payments|pay|billing|card|credit-card|subscribe|purchase|transfer|wire|wallet)\b/i,
    /\/(password|passwords|passwd|reset-password|forgot-password|credentials?|vault|secrets?|tokens?|api-keys?)\b/i,
  ];

  let enabled = false;
  let killed = false;
  let socket = null;
  let wsUrl = DEFAULT_WS_URL;

  function isLoopbackWsUrl(raw) {
    try {
      const u = new URL(String(raw || ""));
      const port = Number(u.port);
      return u.protocol === "ws:" && u.hostname === "127.0.0.1" && !u.username && !u.password && Number.isInteger(port) && port >= 1 && port <= 65535;
    } catch {
      return false;
    }
  }

  function checkSensitiveTarget(targetUrl, context) {
    try {
      const u = new URL(String(targetUrl || ""));
      if (u.protocol !== "https:" && u.protocol !== "http:") return { sensitive: true, reason: "sensitive_scheme_refused" };
      const host = u.hostname.toLowerCase();
      if (SENSITIVE_HOST_RE.some((re) => re.test(host))) return { sensitive: true, reason: "sensitive_origin_refused" };
      const pq = `${u.pathname}${u.search}${u.hash}`;
      if (SENSITIVE_PATH_RE.some((re) => re.test(pq))) return { sensitive: true, reason: "sensitive_path_refused" };
      if (context && context.hasPasswordField) return { sensitive: true, reason: "password_field_refused" };
      if (context && context.hasCaptcha) return { sensitive: true, reason: "captcha_refused" };
      if (context && context.hasPaymentForm) return { sensitive: true, reason: "payment_form_refused" };
      return { sensitive: false, reason: null };
    } catch {
      return { sensitive: true, reason: "invalid_target_url" };
    }
  }

  function disconnect() {
    if (socket) {
      try { socket.close(); } catch { /* ignore */ }
      socket = null;
    }
  }

  function handleIncomingCommand(cmd) {
    if (killed) return { ok: false, verdict: "REFUSE", reason: "relay_killed" };
    if (!enabled) return { ok: false, verdict: "REFUSE", reason: "bridge_disabled" };
    const check = checkSensitiveTarget(cmd && cmd.targetUrl, cmd && cmd.context);
    if (check.sensitive) {
      return { ok: false, verdict: "HANDOFF", handoff_required: true, reason: check.reason };
    }
    return { ok: true, verdict: "ALLOW", action: String(cmd && cmd.action || ""), targetUrl: String(cmd && cmd.targetUrl || "") };
  }

  async function reportTabs(ws) {
    if (!ws || ws.readyState !== 1 || typeof chrome === "undefined" || !chrome.tabs || !chrome.tabs.query) return;
    try {
      const tabs = await chrome.tabs.query({ url: ["https://*/*", "http://*/*"] });
      const safeTabs = (tabs || [])
        .filter((t) => t && t.url && !checkSensitiveTarget(t.url).sensitive)
        .slice(0, 60)
        .map((t) => ({ id: t.id, url: t.url || "", title: t.title || "", active: !!t.active }));
      ws.send(JSON.stringify({
        type: "cmmns-relay-tabs",
        tabs: safeTabs,
      }));
    } catch { /* ignore */ }
  }

  async function executeDiscordRelayAction(cmd) {
    const action = String(cmd && cmd.action || "");
    if (!/^discord_(scan_server|archive_channel|archive_server)$/.test(action)) return null;
    if (typeof chrome === "undefined" || !chrome.tabs) return { ok: false, verdict: "REFUSE", reason: "chrome_tabs_unavailable" };
    const p = (cmd && cmd.params) || {};
    const guildId = String(p.guild_id || "").trim();
    const channelId = String(p.channel_id || "").trim();
    const targetUrl = String(cmd.targetUrl || (guildId ? `https://discord.com/channels/${guildId}${channelId ? `/${channelId}` : ""}` : "https://discord.com/channels/@me"));
    const check = checkSensitiveTarget(targetUrl, cmd && cmd.context);
    if (check.sensitive) return { ok: false, verdict: "HANDOFF", handoff_required: true, reason: check.reason };

    const openTabs = await chrome.tabs.query({ url: ["https://discord.com/*", "https://ptb.discord.com/*", "https://canary.discord.com/*"] }).catch(() => []);
    let tab = (openTabs || []).find((t) => guildId && String(t.url || "").includes(`/channels/${guildId}`)) || (openTabs || [])[0] || null;
    if (!tab) {
      tab = await chrome.tabs.create({ url: targetUrl, active: false });
      await new Promise((r) => setTimeout(r, 2500));
    } else if (guildId && !String(tab.url || "").includes(`/channels/${guildId}`)) {
      await chrome.tabs.update(tab.id, { url: targetUrl });
      await new Promise((r) => setTimeout(r, 2200));
    }
    if (globalThis.PBQuickBg && typeof PBQuickBg.ensureFreshTab === "function") {
      await PBQuickBg.ensureFreshTab(tab.id).catch(() => {});
    }
    const resp = await chrome.tabs.sendMessage(tab.id, {
      type: "pb-discord-relay-run",
      action,
      guildId,
      channelId,
      channelIds: Array.isArray(p.channel_ids) ? p.channel_ids : null,
      maxMessages: Number(p.max_messages) || 0,
      scrollHistory: p.scroll_history !== false,
    }).catch((e) => ({ ok: false, error: String(e && e.message || e) }));
    return { ok: !!(resp && resp.ok), verdict: resp && resp.ok ? "ALLOW" : "REFUSE", action, tabId: tab.id, targetUrl, detail: resp };
  }

  async function detectLiveSensitiveDom(tabId) {
    try {
      const [probe] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          const hasPasswordField = !!document.querySelector('input[type="password"]');
          const hasCaptcha = !!document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], .g-recaptcha, .h-captcha, .cf-turnstile');
          const hasPaymentForm = !!document.querySelector('input[autocomplete="cc-number"], input[name*="cardnumber" i], iframe[src*="stripe.com"], iframe[src*="braintreegateway"]');
          return { hasPasswordField, hasCaptcha, hasPaymentForm };
        },
      });
      return (probe && probe.result) || {};
    } catch {
      return {};
    }
  }

  async function executeWebRelayAction(cmd) {
    const action = String(cmd && cmd.action || "");
    if (!/^web_(scan_media|download_all_media|capture_study|gather_distill|provenance_audit)$/.test(action)) return null;
    if (typeof chrome === "undefined" || !chrome.tabs) return { ok: false, verdict: "REFUSE", reason: "chrome_tabs_unavailable" };
    const p = (cmd && cmd.params) || {};
    const targetUrl = String(cmd && cmd.targetUrl || "").trim();
    const check = checkSensitiveTarget(targetUrl, cmd && cmd.context);
    if (check.sensitive) return { ok: false, verdict: "HANDOFF", handoff_required: true, reason: check.reason };

    const allTabs = await chrome.tabs.query({ url: ["https://*/*", "http://*/*"] }).catch(() => []);
    let tab = (allTabs || []).find((t) => t && t.url === targetUrl)
      || (allTabs || []).find((t) => t && t.url && targetUrl && t.url.startsWith(targetUrl))
      || null;
    if (!tab && p.open_if_missing !== false) {
      tab = await chrome.tabs.create({ url: targetUrl, active: false });
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 250));
        const cur = await chrome.tabs.get(tab.id).catch(() => null);
        if (cur && cur.status === "complete") { tab = cur; break; }
      }
    }
    if (!tab || tab.id == null) {
      return { ok: false, verdict: "REFUSE", reason: "target_tab_not_open", targetUrl };
    }
    const domFlags = await detectLiveSensitiveDom(tab.id);
    const liveCheck = checkSensitiveTarget(tab.url || targetUrl, domFlags);
    if (liveCheck.sensitive) {
      return { ok: false, verdict: "HANDOFF", handoff_required: true, reason: liveCheck.reason, tabId: tab.id };
    }

    if (!globalThis.PBQuickBg) return { ok: false, verdict: "REFUSE", reason: "quick_bg_unavailable" };
    if (action === "web_scan_media") {
      const scan = await PBQuickBg.scanTabMedia(tab.id, Number(p.scroll_steps) || 0);
      return { ok: !!scan, verdict: scan ? "ALLOW" : "REFUSE", action, tabId: tab.id, targetUrl: tab.url || targetUrl, detail: scan };
    }
    if (action === "web_download_all_media") {
      const scan = await PBQuickBg.scanTabMedia(tab.id, Number(p.scroll_steps) || 0);
      const allowedCats = Array.isArray(p.categories) && p.categories.length ? new Set(p.categories) : null;
      const includeNoise = p.include_noise === true;
      const items = ((scan && scan.items) || []).filter((it) => {
        if (!it || !it.url || !/^https?:/i.test(it.url)) return false;
        if (!includeNoise && it.noise) return false;
        if (allowedCats && !allowedCats.has(it.category || "image")) return false;
        return true;
      }).slice(0, Math.max(1, Math.min(250, Number(p.max_items) || 100)));
      const hostSlug = (() => { try { return new URL(tab.url || targetUrl).hostname.replace(/^www\./, ""); } catch { return "web"; } })();
      const folderSlug = `web-${hostSlug.replace(/[^a-z0-9]+/g, "-").slice(0, 40)}-${Date.now().toString(36)}`;
      let saved = 0, failed = 0;
      const savedFiles = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const baseName = (() => { try { return decodeURIComponent(new URL(it.url).pathname.split("/").pop() || "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || `item-${i + 1}`; } catch { return `item-${i + 1}`; } })();
        try {
          const r = await PBQuickBg.download({ url: it.url, filename: `${String(i + 1).padStart(4, "0")}-${baseName}`, site: hostSlug, fixExt: true, study: p.study !== false, library: folderSlug, noSaveAs: true });
          saved++;
          savedFiles.push({ url: it.url, category: it.category, filename: r && r.filename });
        } catch { failed++; }
      }
      return { ok: true, verdict: "ALLOW", action, tabId: tab.id, targetUrl: tab.url || targetUrl, detail: { scanned: (scan && scan.items ? scan.items.length : 0), matched: items.length, saved, failed, folder: folderSlug, files: savedFiles.slice(0, 50) } };
    }
    if (action === "web_capture_study") {
      const res = await PBQuickBg.saveGatherTab(tab.id, { action: "study-bundle", study: p.study !== false });
      return { ok: !!(res && res.ok), verdict: res && res.ok ? "ALLOW" : "REFUSE", action, tabId: tab.id, targetUrl: tab.url || targetUrl, detail: res };
    }
    if (action === "web_gather_distill") {
      const summary = await PBQuickBg.inspectGatherTab(tab.id);
      let saved = null;
      if (p.save_bundle !== false) saved = await PBQuickBg.saveGatherTab(tab.id, { action: "study-bundle", study: true });
      return { ok: !!summary, verdict: summary ? "ALLOW" : "REFUSE", action, tabId: tab.id, targetUrl: tab.url || targetUrl, detail: { summary, saved } };
    }
    if (action === "web_provenance_audit") {
      const audit = await PBQuickBg.auditTabProvenance(tab.id, tab.url || targetUrl);
      return { ok: !!audit, verdict: audit ? "ALLOW" : "REFUSE", action, tabId: tab.id, targetUrl: tab.url || targetUrl, detail: audit };
    }
    return null;
  }

  function connect() {
    if (!enabled || killed || !isLoopbackWsUrl(wsUrl) || typeof WebSocket !== "function") return false;
    disconnect();
    const ws = new WebSocket(wsUrl);
    socket = ws;
    ws.addEventListener("open", () => { reportTabs(ws); });
    ws.addEventListener("message", async (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || "{}"));
        if (msg.type === "cmmns-relay-command") {
          const base = handleIncomingCommand(msg);
          if (!base.ok) {
            ws.send(JSON.stringify({ type: "cmmns-relay-result", id: msg.id, ...base }));
            return;
          }
          const discordReply = await executeDiscordRelayAction(msg);
          const webReply = discordReply ? null : await executeWebRelayAction(msg);
          ws.send(JSON.stringify({ type: "cmmns-relay-result", id: msg.id, ...(discordReply || webReply || base) }));
          reportTabs(ws);
        }
      } catch { /* ignore */ }
    });
    ws.addEventListener("close", () => { if (socket === ws) socket = null; });
    return true;
  }

  function persistState(val) {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ [STORAGE_KEY]: Boolean(val) });
    }
  }

  const api = {
    STORAGE_KEY,
    DEFAULT_WS_URL,
    isLoopbackWsUrl,
    checkSensitiveTarget,
    handleIncomingCommand,
    status() {
      return { enabled, killed, connected: Boolean(socket), wsUrl };
    },
    enable(opts = {}) {
      if (killed) return { ok: false, reason: "relay_killed", enabled: false };
      if (!opts || opts.userApproved !== true) return { ok: false, reason: "approval_required", enabled };
      if (opts.wsUrl && !isLoopbackWsUrl(opts.wsUrl)) return { ok: false, reason: "non_loopback_host", enabled };
      if (opts.wsUrl) wsUrl = opts.wsUrl;
      enabled = true;
      persistState(true);
      if (opts.autoConnect) connect();
      return { ok: true, reason: "enabled_by_user", enabled };
    },
    disable() {
      enabled = false;
      persistState(false);
      disconnect();
      return { ok: true, reason: "disabled_by_user", enabled };
    },
    kill() {
      killed = true;
      enabled = false;
      persistState(false);
      disconnect();
      return { ok: true, verdict: "KILLED", killed: true, enabled: false };
    },
  };

  globalThis.PBWorkstationRelay = api;
})();
