// What X and Reddit actually serve behind what they show. X plays videos and "GIFs" from memory;
// its own post data (the same responses sniff.js already passes on) lists each one's MP4 files, so
// the one with the highest bitrate is taken, and its HLS playlist when no MP4 is listed. X pictures
// are taken at full size. Reddit's player names a ready MP4 with sound when there is one, and
// otherwise its DASH manifest, whose separate video and sound become one MP4 (quick-stream.js).
globalThis.PBQuickSites = globalThis.PBQuickSites || (() => {
  "use strict";
  const host = location.hostname.replace(/^www\./, "");
  const isX = /^(x|twitter)\.com$/.test(host), isReddit = /(^|\.)reddit\.com$/.test(host), isDiscord = /(^|\.)discord\.com$/.test(host);
  const xPosts = new Map(), xByThumb = new Map();
  const thumbKey = (u) => { try { const p = new URL(u, location.href); return p.hostname === "pbs.twimg.com" ? p.pathname.replace(/\.\w+$/, "") : null; } catch { return null; } };

  if (isX) window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || (e.data.source !== "radar-sniff" && e.data.source !== "radar-sniff-replay")) return;
    try {
      for (const t of PB.tweetsIn(e.data.json)) {
        xPosts.set(t.id, { ...(xPosts.get(t.id) || {}), ...t });
        for (const m of t.media || []) { const k = thumbKey(m.url); if (k) xByThumb.set(k, m); }
      }
      while (xPosts.size > 3000) xPosts.delete(xPosts.keys().next().value);
      while (xByThumb.size > 6000) xByThumb.delete(xByThumb.keys().next().value);
    } catch (err) { console.warn("[cmmns] could not read X's media list", err); }
  });

  // What X loaded before this script started (sniff.js keeps the last few responses).
  if (isX) window.postMessage({ source: "radar-sniff-replay-ask" }, location.origin);

  function xVideo(video, m) {
    const poster = video ? video.poster : m && m.url;
    if (m && m.mp4) return { kind: "video", url: m.mp4, poster, gif: m.type === "animated_gif", el: video };
    const generic = video ? PBQuickResolve.fromElementPlain(video) : null;
    if (m && m.hls) return { ...(generic || { kind: "video", el: video, poster }), url: null, streams: [{ type: "hls", url: m.hls }] };
    return generic;
  }

  function xTarget(el) {
    if (el.tagName === "IMG" && /pbs\.twimg\.com\/media\//.test(el.currentSrc || el.src)) return { kind: "image", url: PB.fullSizeUrl(el.currentSrc || el.src), el };
    const video = el.tagName === "VIDEO" ? el : el.closest && el.closest('[data-testid="videoPlayer"], [data-testid="videoComponent"]') && el.closest('[data-testid="videoPlayer"], [data-testid="videoComponent"]').querySelector("video");
    if (!video) return null;
    return xVideo(video, xByThumb.get(thumbKey(video.poster)));
  }
  function xTargetTitled(el) {
    const t = xTarget(el), article = t && el.closest && el.closest("article"), ref = article && xPostId(article);
    return t && ref ? withMeta({ ...t, title: `${ref.handle} ${ref.id}` }, xMeta(article), el.tagName === "IMG" ? el.alt : null) : t;
  }

  const xPostId = (article) => {
    const here = (/\/status\/(\d+)/.exec(location.pathname) || [])[1], links = [...article.querySelectorAll('a[href*="/status/"]')];
    const a = (here && links.find((x) => new RegExp(`/status/${here}(?:$|[/?#])`).test(x.getAttribute("href")))) || links.find((x) => x.querySelector("time")) || links[0];
    const m = a && /\/([^/]+)\/status\/(\d+)/.exec(a.getAttribute("href"));
    return m ? { handle: m[1], id: m[2] } : null;
  };

  const txt = (el) => (el && el.innerText ? el.innerText.replace(/\n{3,}/g, "\n\n").trim() || null : null);
  // A post's text: data-testid and lang when signed in; signed out, X draws it in a pre-wrap block.
  const TEXT = '[data-testid="tweetText"], div[lang], div.whitespace-pre-wrap';
  const xUrl = (handle, id) => `https://x.com/${handle || "i"}/status/${id}`;
  // Matches inside this post only (not a nested quoted post's article), outermost first.
  const own = (article, sel) => [...article.querySelectorAll(sel)].filter((x, _, all) => x.closest("article") === article && !all.some((o) => o !== x && o.contains(x)));

  // The author's own continuation: replies by the same account that the page already loaded.
  // The author's own continuation, only where X's data proves it: each part answers the one before
  // (replyTo) and has the same author. Posts that only sit next to each other on the page are never
  // joined: on a profile or timeline they are unrelated posts (fixed in 3.6.1). { ids, texts, complete }:
  // complete is true for a proved chain, "unknown" when the page may hold one this could not prove.
  function xThreadOf(article, ref, t) {
    const { ids, texts } = PB.threadChain(xPosts.values(), ref.id, t.author || ref.handle);
    if (ids.length) return { ids, texts, complete: true };
    const onStatus = new RegExp(`/status/${ref.id}(?:$|[/?#])`).test(location.pathname), after = nextArticle(article), r = after && xPostId(after);
    return { ids: [], texts: [], complete: onStatus && r && r.handle.toLowerCase() === ref.handle.toLowerCase() ? "unknown" : null };
  }
  const xThread = (article, ref, t) => xThreadOf(article, ref, t).texts;
  function previousArticle(a) {
    const all = [...document.querySelectorAll("article")], i = all.indexOf(a);
    return i > 0 ? all[i - 1] : null;
  }
  function nextArticle(a) {
    const all = [...document.querySelectorAll("article")], i = all.indexOf(a);
    return i >= 0 ? all[i + 1] || null : null;
  }

  // What the post data and the page show about one X post, for the sidecar and the file name.
  function xMeta(article) {
    const ref = xPostId(article);
    if (!ref) return null;
    const t = xPosts.get(ref.id) || {}, langs = own(article, TEXT);
    const name = own(article, `a[href="/${ref.handle}"]`).map((a) => a.innerText.trim()).find((s) => s && !s.startsWith("@")) || null;
    const qm = own(article, 'a[href*="/status/"]').map((a) => /\/([^/]+)\/status\/(\d+)/.exec(a.getAttribute("href"))).find((m) => m && m[2] !== ref.id);
    const q = t.quotedId && xPosts.get(t.quotedId);
    const quoted = q ? { text: q.text, url: xUrl(q.author, t.quotedId), author: q.author } : langs[1] && qm ? { text: txt(langs[1]), url: xUrl(qm[1], qm[2]), author: qm[1] } : null;
    // The post it answers: from X's data, or, on the post's own page, the post drawn just above it.
    const above = !t.replyTo && new RegExp(`/status/${ref.id}(?:$|[/?#])`).test(location.pathname) ? previousArticle(article) : null, ar = above && xPostId(above);
    const parent = t.replyTo ? { text: (xPosts.get(t.replyTo) || {}).text || null, url: xUrl(t.replyToHandle, t.replyTo), author: t.replyToHandle || null }
      : ar ? { text: txt(own(above, TEXT)[0]), url: xUrl(ar.handle, ar.id), author: ar.handle } : null;
    const time = article.querySelector("time");
    // The whole text: X's long-post field when the page loaded it; else what the post shows, marked
    // incomplete when X cut it short behind "Show more".
    const full = t.fullText || (t.text && t.text.length < 2000 ? t.text : null), shown = txt(langs[0]);
    const more = own(article, '[data-testid="tweet-text-show-more-link"]').length > 0 || own(article, "button, a, span[role=button]").some((e) => /^show more$/i.test(e.textContent.trim()));
    // t.co addresses become the addresses they stand for, from X's own data (urls), in the text and cards.
    const ex = (str) => (str ? (t.urls || []).reduce((s, u) => s.split(u.short).join(u.expanded), str) : str), extras = xExtras(article);
    return { site: "x", text: ex(full || (shown && t.text && t.text.length > shown.length ? t.text : shown || t.text || null)), textComplete: !!full || !more, authorName: name, handle: ref.handle, postUrl: xUrl(ref.handle, ref.id),
      postedAt: t.posted || (time && time.dateTime) || PB.snowflakeTime(ref.id), quoted: quoted && { ...quoted, text: ex(quoted.text) }, parent, thread: xThread(article, ref, t).map(ex), threadComplete: xThreadOf(article, ref, t).complete, engagement: xEngagement(article, t),
      ...extras, cards: extras.cards.map((c) => ({ ...c, url: ex(c.url) })), links: t.links || [], fields: xFields(t), edited: t.edits ? true : null,
      items: (t.media || []).map((m, i) => ({ index: i + 1, kind: m.type === "photo" ? "image" : m.type === "animated_gif" ? "gif" : "video", url: m.type === "photo" ? PB.fullSizeUrl(m.url) : m.mp4 || m.url, alt: m.alt || null, width: m.width, height: m.height })),
      quotedMedia: ((q && q.media) || []).map((m) => ({ kind: m.type === "photo" ? "image" : "video", url: m.type === "photo" ? PB.fullSizeUrl(m.url) : m.mp4 || m.url, alt: m.alt || null })) };
  }
  // What X's own post data says beyond the words, as X records it: language, posting app, how many
  // earlier versions, a Community Note, X's paid-partnership mark, a repost's original. Kept by a
  // library (library.js) in its index; X's claims about the post, never ground truth.
  function xFields(t) {
    const f = { lang: t.lang, client: t.client, edits: t.edits, community_note: t.note, community_note_id: t.noteId, paid_partnership: t.paidPartnership, repost_of: t.repostOf, views: t.views };
    return Object.fromEntries(Object.entries(f).filter(([, v]) => v != null));
  }

  // Replies, reposts, quotes, likes, bookmarks and views as the page or X's data shows them at save time.
  function xEngagement(article, t) {
    const fromData = { replies: t.replies, reposts: t.reposts, quotes: t.quotes, likes: t.likes, bookmarks: t.bookmarks, views: t.views };
    const out = {};
    for (const [k, v] of Object.entries(fromData)) if (v != null) out[k] = v;
    const label = (id) => { const b = own(article, `[data-testid="${id}"]`)[0]; const m = b && /^([\d.,]+[KMB]?)\s/i.exec(b.getAttribute("aria-label") || ""); return m ? m[1] : null; };
    for (const [k, id] of [["replies", "reply"], ["reposts", "retweet"], ["likes", "like"], ["bookmarks", "bookmark"]]) if (out[k] == null) { const v = label(id); if (v) out[k] = v; }
    if (out.views == null) { const a = own(article, 'a[href$="/analytics"]')[0]; const m = a && /^([\d.,]+[KMB]?)\s/i.exec(a.getAttribute("aria-label") || ""); if (m) out.views = m[1]; }
    return Object.keys(out).length ? out : null;
  }

  // Link cards and polls as X draws them in the post (signed in; signed out X shows neither).
  function xExtras(article) {
    const cards = own(article, '[data-testid="card.wrapper"]').map((c) => {
      const a = c.querySelector("a[href]");
      const title = [...c.querySelectorAll("span")].map((s) => s.textContent.trim()).filter((s) => s.length > 3 && !/^From /.test(s)).sort((x, y) => y.length - x.length)[0] || null;
      return a ? { url: a.href, title } : null;
    }).filter(Boolean);
    const pollBox = own(article, '[data-testid="cardPoll"]')[0];
    let poll = null;
    if (pollBox) {
      const lines = pollBox.innerText.split("\n").map((l) => l.trim()).filter(Boolean), options = [];
      // Results read "label, then its share" or "share, then its label"; the first two lines say which.
      const PCT = /^\d+(\.\d+)?%$/, after = PCT.test(lines[1] || "");
      for (let i = 0; i < lines.length; i++) {
        if (/votes?|left|final results/i.test(lines[i]) || PCT.test(lines[i])) continue;
        const r = after ? lines[i + 1] : lines[i - 1];
        options.push({ label: lines[i], result: PCT.test(r || "") ? r : null });
      }
      const foot = lines.filter((l) => /votes?|left|final results/i.test(l));
      poll = { options, total: foot.find((l) => /votes?/i.test(l)) || null, status: foot.find((l) => /left|final/i.test(l)) || null };
    }
    return { cards, poll };
  }
  const withMeta = (item, meta, alt) => (item ? { ...item, meta: meta ? { ...meta, alt: alt || null } : null } : item);

  // Every picture and video in one X post, with a title for the file names.
  // The media of one post's own article, each with the given words.
  function xMediaOf(article, meta) {
    const ref = xPostId(article), known = ref && xPosts.get(ref.id);
    const videos = [...article.querySelectorAll("video")].filter((v) => v.closest("article") === article);
    const pics = own(article, 'img[src*="pbs.twimg.com/media/"]');
    if (known && known.media) {
      let v = 0, p = 0;
      const items = known.media.map((m) => (m.type === "photo" ? withMeta({ kind: "image", url: m.url }, meta, (pics[p++] || {}).alt) : withMeta(xVideo(videos[v++] || null, m), meta, null))).filter(Boolean);
      if (items.length) return items;
    }
    return [...pics.map((i) => withMeta(xTarget(i), meta, i.alt)), ...videos.map((x) => withMeta(xTarget(x), meta, null))].filter(Boolean);
  }

  // Every picture and video in one X post. On the post's own page, the author's thread below it
  // (their replies the page has loaded, in order) comes too, all under the first post's words.
  function xPost(article) {
    const ref = xPostId(article), meta = xMeta(article);
    const title = ref ? `${ref.handle} ${ref.id}` : document.title;
    const items = xMediaOf(article, meta);
    // The thread's media only where its chain is proved (xThreadOf), from the articles the page drew.
    const chain = ref ? xThreadOf(article, ref, xPosts.get(ref.id) || {}).ids : [];
    for (const id of chain) {
      const a = [...document.querySelectorAll("article")].find((x) => { const r = xPostId(x); return r && r.id === id; });
      if (a) items.push(...xMediaOf(a, meta));
    }
    return { title, items, thread: items.length > xMediaOf(article, meta).length };
  }

  // The host chain from an element out through any shadow roots.
  function closestAcross(el, selector) {
    for (let n = el; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null) if (n.matches && n.matches(selector)) return n;
    return null;
  }

  function redditVideo(player) {
    let best = null;
    try {
      const pm = JSON.parse(player.getAttribute("packaged-media-json") || "null");
      const perms = (((pm || {}).playbackMp4s || {}).permutations || []).filter((p) => p.source && p.source.url);
      best = perms.sort((a, b) => (b.source.dimensions || {}).width - (a.source.dimensions || {}).width)[0] || null;
    } catch { /* no packaged file */ }
    const video = player.querySelector("video") || (player.shadowRoot && player.shadowRoot.querySelector("video"));
    const poster = player.getAttribute("poster") || (video && video.poster) || null;
    if (best) return { kind: "video", url: best.source.url, poster, el: video || player };
    const src = player.getAttribute("src") || "";
    const id = (/v\.redd\.it\/([\w-]+)/.exec(src) || [])[1];
    const streams = [];
    if (/\.m3u8/.test(src)) streams.push({ type: "hls", url: src });
    if (id) streams.push({ type: "dash", url: `https://v.redd.it/${id}/DASHPlaylist.mpd` });
    return { kind: "video", url: null, streams, poster, el: video || player, protected: video && video.mediaKeys ? "The page plays this media through Encrypted Media Extensions (DRM)." : null };
  }

  const redditImg = (img) => {
    const u = PB.largestSource({ src: img.getAttribute("src") || img.dataset.lazySrc, srcset: img.getAttribute("srcset") || img.dataset.lazySrcset || "", layoutWidth: img.width }, { base: location.href });
    return u && /redd\.it\//.test(u) ? { kind: /\.gif(?:$|[?#])/i.test(u) ? "gif" : "image", url: PB.fullSizeUrl(u), el: img } : null;
  };

  // Title, self-text, author, subreddit and time, from the post's own attributes and text.
  function redditMeta(post) {
    const a = (k) => post.getAttribute(k) || null, link = a("permalink");
    const flair = post.querySelector("shreddit-post-flair, flair-tag, [slot='post-flair']");
    const body = post.querySelector('[slot="text-body"]'), hrefs = body ? [...body.querySelectorAll("a[href]")].map((x) => x.href).filter((u) => /^https?:/.test(u)) : [];
    return { site: "reddit", title: a("post-title"), text: txt(body), handle: a("author") ? "u/" + a("author") : null,
      subreddit: a("subreddit-prefixed-name"), postUrl: link ? new URL(link, location.href).href : location.href, postedAt: a("created-timestamp"),
      flair: flair ? txt(flair) : null, links: [...redditLink(post), ...hrefs], fields: redditFields(post), edited: post.hasAttribute("edited-timestamp") || null,
      engagement: (() => { const e = {}; for (const [k, at] of [["score", "score"], ["comments", "comment-count"]]) if (a(at) != null) e[k] = a(at); return Object.keys(e).length ? e : null; })() };
  }

  // A link post's target, and what the post's own attributes say about it.
  function redditLink(post) {
    const h = post.getAttribute("content-href");
    try { return h && !/(^|\.)reddit\.com$/.test(new URL(h, location.href).hostname) ? [new URL(h, location.href).href] : []; } catch { return []; }
  }
  function redditFields(post) {
    const f = { post_type: post.getAttribute("post-type"), domain: post.getAttribute("domain"), nsfw: post.hasAttribute("nsfw") || null, spoiler: post.hasAttribute("spoiler") || null };
    return Object.fromEntries(Object.entries(f).filter(([, v]) => v != null && v !== ""));
  }

  function redditTarget(el) {
    const player = closestAcross(el, "shreddit-player, shreddit-player-2");
    const t = player ? redditVideo(player) : el.tagName === "IMG" ? redditImg(el) : null;
    const post = t && closestAcross(el, "shreddit-post");
    return t && post ? withMeta({ ...t, title: post.getAttribute("post-title") || null }, redditMeta(post), el.tagName === "IMG" ? el.alt : null) : t;
  }

  // Every picture or video in one Reddit post; a gallery gives every picture in order.
  function redditPost(post) {
    const title = post.getAttribute("post-title") || document.title;
    const players = [...post.querySelectorAll("shreddit-player, shreddit-player-2")];
    const meta = redditMeta(post);
    if (players.length) return { title, items: players.map((p) => withMeta(redditVideo(p), meta, null)) };
    const gallery = post.querySelector("gallery-carousel");
    const imgs = gallery ? [...gallery.querySelectorAll("li img, figure img")] : [...post.querySelectorAll('[slot="post-media-container"] img, img.media-lightbox-img, img[src*="i.redd.it"], img[src*="preview.redd.it"]')];
    const seen = new Set();
    const found = imgs.map((i) => [redditImg(i), i.alt]).filter(([t]) => t && !seen.has(t.url) && seen.add(t.url));
    meta.items = found.map(([t, alt], i) => ({ index: i + 1, kind: t.kind, url: t.url, alt: alt || null }));
    const items = found.map(([t, alt]) => withMeta(t, meta, alt));
    return { title, items, gallery: !!gallery };
  }

  // A comment on a Reddit user page: its words, author, time, and the post and subreddit it sits in,
  // from the element's own attributes and its permalink (/r/<sub>/comments/<post>/<slug>/<comment>/).
  const COMMENT = "shreddit-profile-comment, shreddit-comment";
  function redditCommentMeta(node) {
    const a = (...ks) => ks.map((k) => node.getAttribute(k)).find((v) => v) || null;
    const anchor = node.querySelector('a[href*="/comments/"]'), link = a("permalink", "href", "comment-permalink") || (anchor && anchor.getAttribute("href"));
    const m = /\/r\/([^/]+)\/comments\/([a-z0-9]+)\/[^/]*\/([a-z0-9]+)/i.exec(link || "");
    const id = a("thingid", "comment-id") || (m ? "t1_" + m[3] : null), sub = a("subreddit-prefixed-name") || (m ? "r/" + m[1] : null);
    const body = node.querySelector('[slot="comment"], [id$="-comment-rtjson-content"], [id$="-post-rtjson-content"], .md');
    const time = node.querySelector("time[datetime], faceplate-timeago[ts]");
    if (!id && !link) return null;
    return { site: "reddit", kind: "text", id: id ? (/^t1_/.test(id) ? id : "t1_" + id) : null, text: txt(body || node), handle: a("author") ? "u/" + a("author") : null, subreddit: sub,
      postUrl: link ? new URL(link, location.href).href : null, postedAt: a("created-timestamp") || (time && (time.getAttribute("datetime") || time.getAttribute("ts"))),
      parentPost: a("post-id", "postid") || (m ? "t3_" + m[2] : null), parent: m ? { url: new URL(`/r/${m[1]}/comments/${m[2]}/`, location.href).href, text: a("post-title"), author: null } : null,
      engagement: a("score") != null ? { score: a("score") } : null, fields: {} };
  }

  // Discord attachment URL upgrade: switch resized media.discordapp.net proxy back to full-res cdn.discordapp.com
  // while keeping Discord signed expiry tokens (ex, is, hm) intact and dropping width/height downscaling params.
  function discordFullUrl(raw) {
    if (!raw || !/^https?:/i.test(raw)) return null;
    try {
      const u = new URL(raw, location.href);
      if (u.hostname === "media.discordapp.net" && /^\/attachments\//.test(u.pathname)) {
        u.hostname = "cdn.discordapp.com";
      }
      if (/(^|\.)(discord\.com|discordapp\.com|discordapp\.net)$/i.test(u.hostname)) {
        for (const p of ["width", "height", "quality", "format"]) u.searchParams.delete(p);
      }
      return u.toString();
    } catch { return raw; }
  }

  function isDiscordUiNoise(url, el) {
    const u = String(url || "");
    if (/\/(emojis|avatars|role-icons|icons|banners|clan-badges|badge-icons|guild-tag-badges)\//i.test(u)) return true;
    if (el && el.tagName === "IMG") {
      const w = el.naturalWidth || el.width || 0, h = el.naturalHeight || el.height || 0;
      if ((w > 0 && w < 64) && (h > 0 && h < 64)) return true;
    }
    return false;
  }

  const DISCORD_MSG_SEL = 'li[id^="chat-messages-"], [data-list-item-id^="chat-messages___"], [role="article"][class*="message_"], div[class*="messageListItem_"]';

  function discordServerInfo() {
    const m = /^\/channels\/([^/]+)(?:\/([^/]+))?/.exec(location.pathname);
    const guildId = m ? m[1] : "@me";
    const isDm = guildId === "@me";
    let serverName = isDm ? "Direct Messages" : `Server ${guildId}`;
    if (!isDm) {
      const hdr = document.querySelector('nav[aria-label*="Channels"] header h2, nav[aria-label*="channels"] header h2, [class*="guildName_"], [class*="header_"] h2[class*="name_"], h2[class*="name_"]');
      const ariaNav = document.querySelector('nav[aria-label*=" (server)"], nav[aria-label*="server"]');
      const ariaName = ariaNav && (ariaNav.getAttribute("aria-label") || "").replace(/\s*\(server\).*$/i, "").trim();
      const titleParts = String(document.title || "").split("|").map((s) => s.trim()).filter(Boolean);
      const fromTitle = titleParts.length >= 2 && !/^Discord$/i.test(titleParts[1]) ? titleParts[1] : null;
      const picked = (hdr && hdr.innerText && hdr.innerText.trim()) || fromTitle || ariaName;
      if (picked && !/^Direct Messages$/i.test(picked)) serverName = picked;
    }
    return { guildId, isDm, serverName };
  }

  function discordChannelInfo() {
    const srv = discordServerInfo();
    const m = /^\/channels\/([^/]+)\/([^/]+)/.exec(location.pathname);
    const titleEl = document.querySelector('h1[class*="title_"], [class*="titleWrapper_"] h1, section[aria-label="Channel header"] h1, header h1, h1[class*="heading-"]');
    const rawTitle = document.title.replace(/^(\(\d+\)\s*)?/, "").replace(/\s*\|\s*Discord.*$/i, "").split("|")[0].replace(/^[@#]/, "").trim();
    const name = (titleEl && titleEl.innerText ? titleEl.innerText.replace(/^[@#]/, "").trim() : rawTitle) || (m ? `channel-${m[2]}` : srv.isDm ? "home" : "server");
    return { guildId: srv.guildId, serverName: srv.serverName, isDm: srv.isDm, channelId: m ? m[2] : null, channelName: name };
  }

  function discordDiscoverChannels(doc = document) {
    const srv = discordServerInfo();
    const targetGuild = srv.guildId;
    const found = new Map();
    const links = doc.querySelectorAll('a[href^="/channels/"], a[data-list-item-id^="channels___"]');
    for (const a of links) {
      const href = a.getAttribute("href") || "";
      const m = /^\/channels\/([^/]+)\/(\d+)/.exec(href);
      if (!m) continue;
      const [, gid, cid] = m;
      if (targetGuild && gid !== targetGuild) continue;
      if (found.has(cid)) continue;
      const aria = (a.getAttribute("aria-label") || "").trim();
      const nameEl = a.querySelector('[class*="channelName_"], [class*="name_"], [class*="overflow_"]') || a;
      const rawName = (nameEl.innerText || aria || cid).split("\n")[0].replace(/^[@#]/, "").trim();
      const cleanName = rawName.replace(/\s*\((?:text|voice|forum|announcement|stage)\s+channel\)\s*$/i, "").trim() || `channel-${cid}`;
      const isVoice = /voice channel|stage channel/i.test(aria) && !/text/i.test(aria);
      if (isVoice) continue;
      const kind = gid === "@me" ? "dm" : /forum/i.test(aria) ? "forum" : /thread/i.test(aria) ? "thread" : /announcement/i.test(aria) ? "announcement" : "text";
      found.set(cid, { guildId: gid, channelId: cid, name: cleanName, href: `/channels/${gid}/${cid}`, kind, active: location.pathname.startsWith(`/channels/${gid}/${cid}`) });
    }
    const cur = discordChannelInfo();
    if (cur.channelId && !found.has(cur.channelId)) {
      found.set(cur.channelId, { guildId: cur.guildId, channelId: cur.channelId, name: cur.channelName, href: `/channels/${cur.guildId}/${cur.channelId}`, kind: cur.isDm ? "dm" : "text", active: true });
    }
    return [...found.values()];
  }

  function discordMessageMeta(node) {
    if (!node) return null;
    const ch = discordChannelInfo();
    const idRaw = node.id || node.getAttribute("data-list-item-id") || "";
    const msgId = (idRaw.match(/(\d{15,22})$/) || [])[1] || String(Date.now());
    const authorEl = node.querySelector('[id^="message-username-"] span, h3 span[class*="username"], [class*="username_"]');
    const bodyEl = node.querySelector('[id^="message-content-"], [class*="messageContent_"]');
    const timeEl = node.querySelector("time[datetime]");
    const links = [...new Set([...node.querySelectorAll("a[href]")].map((a) => a.href).filter((u) => /^https?:/.test(u) && !/discord\.com\/channels\//.test(u)))];
    const threadLinks = [...new Set([...node.querySelectorAll('a[href*="/channels/"]')].map((a) => a.href).filter((u) => /\/channels\/[^/]+\/\d+/.test(u)))];
    return {
      site: "discord",
      title: `${ch.serverName} ${ch.channelName} ${msgId}`,
      text: txt(bodyEl),
      handle: txt(authorEl) || "discord-user",
      authorName: txt(authorEl) || null,
      postUrl: `https://discord.com/channels/${ch.guildId}/${ch.channelId || "unknown"}/${msgId}`,
      postedAt: timeEl ? timeEl.getAttribute("datetime") : null,
      links,
      threadLinks,
      fields: { guild_id: ch.guildId, server_name: ch.serverName, channel_id: ch.channelId || "unknown", channel_name: ch.channelName, message_id: msgId },
    };
  }

  function discordMessageMedia(node, { includeSmall = false } = {}) {
    const meta = discordMessageMeta(node);
    const seen = new Set(), items = [];
    const pushItem = (kind, rawUrl, alt, el) => {
      const url = discordFullUrl(rawUrl);
      if (!url || seen.has(url)) return;
      if (!includeSmall && isDiscordUiNoise(url, el)) return;
      seen.add(url);
      items.push(withMeta({ kind, url, el: el || null }, meta, alt || null));
    };
    // 1. Direct attachment links (original full-resolution files, PDFs, 3D GLBs, ZIPs, videos, audio, images)
    for (const a of node.querySelectorAll('a[href*="cdn.discordapp.com/attachments/"], a[href*="media.discordapp.net/attachments/"], a[class*="originalLink_"], a[class*="fileNameLink_"], [class*="mosaicItem_"] a[href], [class*="imageContainer_"] a[href], a[download]')) {
      const u = a.href;
      if (!u || !/^https?:/i.test(u)) continue;
      if (!/discordapp\.(?:com|net)\/attachments\/|cdn\.discordapp\.com|\.(?:png|jpe?g|webp|avif|gif|mp4|webm|mov|mkv|wav|flac|mp3|ogg|opus|pdf|glb|gltf|obj|stl|hdr|exr|csv|tsv|json|jsonl|parquet|zip)(?:$|[?#])/i.test(u) && !a.hasAttribute("download")) continue;
      const k = PB.classifyMediaKind ? PB.classifyMediaKind({ url: u }) : (PB.mediaKindOf("", u) || "file");
      const kind = k === "image" ? (/\.gif(?:$|[?#])/i.test(u) ? "gif" : "image") : k === "video" || k === "audio" ? k : "file";
      pushItem(kind, u, a.textContent && a.textContent.trim(), a);
    }
    // 2. Rendered images, videos, embeds, and voice/audio players inside the message accessories
    for (const v of node.querySelectorAll("video")) {
      const u = v.currentSrc || v.src || (v.querySelector("source") && v.querySelector("source").src);
      if (u && /^https?:/i.test(u)) pushItem("video", u, v.getAttribute("aria-label"), v);
    }
    for (const au of node.querySelectorAll("audio")) {
      const u = au.currentSrc || au.src || (au.querySelector("source") && au.querySelector("source").src);
      if (u && /^https?:/i.test(u)) pushItem("audio", u, au.getAttribute("aria-label"), au);
    }
    for (const img of node.querySelectorAll('[id^="message-accessories-"] img, [class*="imageWrapper_"] img, [class*="embedMedia_"] img, [class*="embedImage_"] img, [class*="embedThumbnail_"] img, [class*="mediaAttachmentsContainer_"] img, [class*="attachment_"] img, img[src*="discordapp"]')) {
      const link = img.closest("a[href]");
      const raw = (link && /discordapp\.(?:com|net)\/attachments\//.test(link.href) ? link.href : null) || img.currentSrc || img.src;
      if (!raw || /^data:/i.test(raw)) continue;
      pushItem(/\.gif(?:$|[?#])/i.test(raw) ? "gif" : "image", raw, img.alt, img);
    }
    return { title: (meta && meta.title) || document.title, items, meta };
  }

  function discordTarget(el) {
    const msg = closestAcross(el, DISCORD_MSG_SEL);
    const meta = msg ? discordMessageMeta(msg) : null;
    if (el.tagName === "VIDEO" || el.tagName === "AUDIO") {
      const u = discordFullUrl(el.currentSrc || el.src || (el.querySelector("source") && el.querySelector("source").src));
      return u ? withMeta({ kind: el.tagName === "AUDIO" ? "audio" : "video", url: u, el }, meta, null) : null;
    }
    if (el.tagName === "IMG") {
      const link = el.closest && el.closest("a[href]");
      const raw = (link && /discordapp\.(?:com|net)\/attachments\//.test(link.href) ? link.href : null) || el.currentSrc || el.src;
      const u = discordFullUrl(raw);
      return u && !isDiscordUiNoise(u, el) ? withMeta({ kind: /\.gif(?:$|[?#])/i.test(u) ? "gif" : "image", url: u, el }, meta, el.alt) : null;
    }
    return null;
  }

  // Instagram reads its own page data (quick-instagram.js).
  const ig = () => globalThis.PBQuickInstagram || null;
  return Object.freeze({
    isX, isReddit, isDiscord, COMMENT, DISCORD_MSG_SEL, xData: () => xPosts, xUrl, discordFullUrl, discordServerInfo, discordChannelInfo, discordDiscoverChannels, discordMessageMedia, discordMessageMeta,
    commentMetaOf: (node) => (isReddit ? redditCommentMeta(node) : null),
    targetFor: (el) => (isX ? xTargetTitled(el) : isReddit ? redditTarget(el) : isDiscord ? discordTarget(el) : ig() ? ig().targetFor(el) : null),
    postMedia: (node) => (isX ? xPost(node) : isReddit ? redditPost(node) : isDiscord ? discordMessageMedia(node) : { title: document.title, items: [] }),
    // The post an element sits in, and that post's words, for a note of a text post.
    postOf: (el) => (el ? closestAcross(el, isX ? "article" : isReddit ? "shreddit-post" : isDiscord ? DISCORD_MSG_SEL : "article") : null),
    postMetaOf: (node) => (isX ? xMeta(node) : isReddit ? redditMeta(node) : isDiscord ? discordMessageMeta(node) : null),
  });
})();
