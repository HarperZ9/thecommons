<p align="center">
  <img src="docs/media/banner-cmmns.png" alt="The Commons (CMMNS): Local-first archival, provenance capture, and direct multi-site .mp4/.flac/transcript study pipeline." width="100%">
</p>

# The Commons (`thecommons` / CMMNS)

**Protecting the shared civic commons.** Public knowledge erodes when evidence hides behind opaque platform engagement ranking, cloud C2PA signing silos, or vanishing threads. The Commons (`HarperZ9/thecommons`, `v3.15.0`, spoken "commons", `AGPL-3.0-only` extension and CLI, `MIT` `kernels/`, `CC-BY-4.0` data and docs) puts local-first provenance, primary-record tracing, a universal all-website top-layer Commons Suite dock (`Download All`, `Gather -> Distill`, `Provenance & Tools`, `MCP Relay`), Discord full-channel and entire-server archival, X Likes and Bookmarks hybrid scrolling, universal arbitrary-site deep media crawling, Daylight (`53,000+` indexed local-first captures), and BuildLang `N151` WASM/native multimodal study digestion directly into your browser and terminal, with zero server telemetry and zero platform gatekeeping.

On social platforms (X, YouTube, Reddit, Discord, Facebook, Instagram, Bluesky, Threads, TikTok, and Mastodon servers you enable), hovering a reply opens an evidence window beside it: platform account placement, coordination signals, posting cadence, argument structure, and 19,000 ClaimReview fact-checker records across 319 outlets. Inside Discord, inline download and study controls plus a one-click **Download All** channel exporter walk full channel history, filter tiny emojis and avatars, and save full-resolution media alongside `daylight.sidecar/1` and `study_digest.json`. On X Likes and Bookmarks, hybrid scrolling captures collections without blocking native webpage scrolling. On any webpage, the universal deep crawler scans Shadow DOM, `<picture><source srcset>`, lazy attributes, CSS backgrounds, `<video>`/`<audio>`, direct PDF/3D/dataset links, Schema.org, RSS, Atom, and JSON data islands, drops tiny UI spinners and tracking pixels (`< 128 px`), deduplicates to highest resolution, categorizes across 7 modalities, and exports every shown item into `daylight.sidecar/1`, `manifest-*.jsonl`, and deterministic `harrington-tri-channel/1` deep study digestion. From the terminal, The Commons drives a direct multi-site and YouTube `.mp4`, `.flac`, and transcript study pipeline (`#150..#152`), indexes a `465,147`-record multimodal corpus (`N101` typed `bld_code` descriptors across `168,862` photos, `5,301` videos, `3,135` audio tracks, and `287,849` documents), runs `33` zero-dependency Browser and Node V8 WebAssembly verification modules (`kernels/wasm-bridge-v8/` including `cmmns_deep_digestion_n151.wasm`), and verifies RFC 6962 `O(N log N)` Merkle provenance bundles (`cmmns provenance cib-verify`, `28/28` proofs plus fail-closed PII firewall) offline. On a phone, tap the post's CMMNS button. The Commons was previously hosted at `HarperZ9/cmmns` (formerly Daylight Commons, and Radar before that; `HarperZ9/cmmns` and `HarperZ9/provenance-badges` are archived pointers to this repository).

Explore: [Overview](https://harperz9.github.io/cmmns.html), [Getting Started and Migration Guide](docs/GETTING-STARTED-AND-MIGRATION.md), [Install guide](https://harperz9.github.io/thecommons/install.html), [How it works](https://harperz9.github.io/thecommons/how-it-works.html), [Transparency](https://harperz9.github.io/thecommons/transparency.html), [Privacy](https://harperz9.github.io/thecommons/privacy.html), [Store packaging checklist](docs/store/PACKAGING-CHECKLIST.md), [llms.txt](llms.txt), [CITATION.cff](CITATION.cff), [funding.json](funding.json).

![CMMNS installed, a synthetic thread, a reply's window and its evidence, a lookup's receipts, and the saved chain checked offline](docs/demo/demo-install-to-verify.gif)

## Install

**One-command install (downloads the release archive, verifies `SHA256SUMS` fail-closed, unpacks the extension, and installs the `cmmns` / `thecommons` CLI):**

Windows (PowerShell):
```powershell
irm https://raw.githubusercontent.com/HarperZ9/thecommons/main/install.ps1 | iex
```

Linux / macOS:
```sh
curl -fsSL https://raw.githubusercontent.com/HarperZ9/thecommons/main/install.sh | sh
```

Verify any site's AI and Web provenance surface offline (`agent-card.json`, `llms.txt`, Schema.org JSON-LD, hidden prompt-injection scan, and `engine-receipt/1` hashes):

```sh
node bin/radar.mjs provenance verify <site-dir> --origin https://harperz9.github.io/ --json
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the printed `ext` folder (`%LOCALAPPDATA%\CMMNS\ext` on Windows, `~/.cmmns/ext` on Linux/macOS).

**Manual Chrome, Edge or Brave install**
1. Download `cmmns-chrome-<version>.zip` from the latest release and unzip it.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Pick your sites on the first-run page and press **Start CMMNS**.

**Firefox (128 or later)**
1. Download `cmmns-firefox-<version>.xpi` from the latest release.
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and pick the file.
   Firefox removes temporary add-ons on restart until a signed build is published.

To check a download, compare it with the signed `SHA256SUMS` from the same release, either on the
[install page](https://harperz9.github.io/cmmns/install.html) or offline with
`node scripts/verify-release.mjs <folder>`. Release key id `0e5e 1984 0565 840c 977e 0f03 6c9a c021`.

**Command line, no install step.** Unzip `cmmns-cli-<version>.zip` from a release and run it with
Node 22 or later on a saved thread or your own export:

```
node bin/radar.mjs analyze saved-thread.html
```

New here? Read the full [User & Developer Getting-Started and Domain Migration Guide](docs/GETTING-STARTED-AND-MIGRATION.md); [Quick start](docs/guide/QUICKSTART.md) has one short recipe per feature, and [Troubleshooting](docs/guide/TROUBLESHOOTING.md) plus [questions and answers](docs/guide/FAQ.md) cover the rest.

## What the window shows

- **Place:** where X labels the account as based, and a sign when a reply speaks as a local of
  somewhere else ("here in France" from an account labelled elsewhere). On Instagram and Facebook it
  uses what Meta shows when you open an account's "About this account" or a Page's "Page
  transparency". On Bluesky, which shows no location, it gives the join date and the labels
  Bluesky's moderation service applied.
- **Account:** age, renames, sign-up handles, follow patterns, Reddit karma for the account's age.
- **Posting:** a 24-hour posting clock, the last 14 days, the apps it posts from, reply speed.
- **Coordination:** the same text from several accounts, the same upload carried by many, wording
  that turns up in other threads you opened, replies that arrive in bursts.
- **Language:** slurs, calls for violence, dehumanising language, spam patterns and machine-writing
  signs, each with the words that matched. Rhetoric is read in English, French, Spanish, German,
  Portuguese, Italian, Arabic, Russian, Ukrainian, Chinese and Hindi (Devanagari and Latin spelling).
- **Sources:** who owns a linked outlet, and state links where a cited report or official document
  names the site or account.
- **Site cards:** rest the pointer on any link for the site's owner, owner type, founding year and
  country from Wikidata, any cited state link, and its fact-check record ("24 reviews by 13
  fact-checkers since 2017-03-03"). **Site card for this page** in the toolbar menu does the same for
  the site you are reading. Labels under Google, Bing and DuckDuckGo results can be turned on in the
  options.
- **Fact-checked claims:** when a post closely matches a claim a fact-checker has reviewed, the
  fact-checker's name, their rating in their own words and a link. About 19,000 reviews from 319
  fact-checkers ship inside the extension. A Community Note on a post is shown first.
- **Other coverage (off by default):** on a click, other outlets covering the same story, read from
  each outlet's own news feed. Pick outlets from a suggested list spanning 18 countries or add any
  RSS or Atom address.
- **Media:** media first uploaded long before the post that shows it, with reverse image search.
- **Launch campaigns (X, not measured yet):** on a launch post and its repost and quote lists, how
  the engagement compares with the account's own posts, shared bio templates and join-date waves,
  Paid partnership labels and unlabelled look-alike quotes, and accounts seen on other launches you
  opened.
- **Thread report:** whether the most extreme replies come mostly from flagged accounts, with 95%
  intervals. It says "skewed" only when the intervals do not overlap. A reply timeline shows when
  the replies arrived, with timing bursts marked, and **Save thread** keeps the loaded replies with
  their times and badges as one note or as JSON Lines on your computer.
- **History page:** the accounts and sites your threads keep leading back to.
- **Pressure lens (off by default):** urgency, shrinking the ask, a newcomer vouching, crediting both
  sides to close a dispute, "check it yourself" and "that's just noise", in messages from anyone.
  Held out, it was right on 8 of its 9 marks and found 8 of 47 moves, so silence is not a clean bill.

Each sign shows its measured precision from the evaluation in `project-docs/EVALUATION.md`, or "not
measured yet". The options page lists every sign with its figure. Every finding type is explained on
the [how it works page](https://harperz9.github.io/cmmns/how-it-works.html).

Keyboard: focus a post to open its window, <kbd>Alt</kbd>+<kbd>R</kbd> to move into it, arrow keys
between its tabs, <kbd>Esc</kbd> to close it.

## Quotes, counts, documents and corrections

Turn on **Discourse checks** in the options and the window adds five more, all on this device:
- **Where a quote comes from.** A quoted line is looked up in eleven public-domain works (Marcus
  Aurelius, Schopenhauer, Nietzsche, Plato, Dostoevsky, Epictetus) and in a sourced list of famous
  misquotes. It says found, close paraphrase, listed as misattributed, or not found, and not found
  proves nothing. A list of one-line sayings pinned on names is counted with its sources.
- **Accounts named after someone who died,** with the name in the handle or a word like "Quotes",
  from Wikidata. Names a living person shares are left out.
- **Counts with their sample size:** 45/50 gets its 95% interval, and two arms are compared.
- **The post's words against the pages it shows,** read from the images with "Read text in images"
  on: which of the post's terms are on which page, and which are on none.
- **Replies that bring a source or name an error,** ranked by the source, never by likes.

**Argument lens** (its own switch): the parts of an argument (premises, conclusions, turns) at the
words that join them, in five languages; the kind of claim each sentence makes; where a post goes
beyond what it states; and posts that rearrange their sources' facts. Details in
[project-docs/ARGUMENT-LENS.md](project-docs/ARGUMENT-LENS.md).

Each can be saved with its post as a study item. Held out, the quote finder named the right passage
for 8 of the 8 quotes it placed and found 8 of 11; details in
[project-docs/DISCOURSE.md](project-docs/DISCOURSE.md).

## Download, save, convert and keep media

Rest the pointer on any picture, GIF or video for a moment and a small **Download** button shows in its
corner, even where the site blocks right-click (Alt+Shift+D does the same from the keyboard). **Study**
keeps it in a study folder, and text posts and selections save as notes. Or right-click any picture, GIF
or video and choose **Download**: it lands in your Downloads folder in one
click, with its real type and a name from the page. X and Reddit posts get a quiet **Download** button
that saves every picture and video in the post, videos with their sound. **Download as GIF** makes a
real GIF from the MP4 that sites send in place of GIFs. **Copy** and **Copy link** sit beside it.
Other tools can use the same code: `import { assembleStream, encodeGif } from "cmmns/media"`
([project-docs/MEDIA-LIBRARY.md](project-docs/MEDIA-LIBRARY.md)).

To keep a file as evidence, right-click any image, GIF, video or audio and choose **Save to CMMNS**, or use **Save media from
this page** in the toolbar menu. A video the page streams is put together from its HLS or DASH
segments. Each file goes into an investigation case, with its SHA-256, address, page and time and an
optional Internet Archive copy, or into a moodboard with tags and notes. **Collections** shows them as
a grid. Protected media (DRM or encrypted streams) is never saved, and CMMNS says so.

**Capture as evidence** (right-click a picture, video or sound) saves the file and its note, a
picture of the visible page and a capture record: the file's SHA-256 before any words went in, what
the page showed, the time, and what the capture kept and lost, part by part. Each capture adds a
line to a hash chain in your browser; `cmmns capture verify <folder>` checks them all. Details:
[project-docs/EVIDENCE-CAPTURE.md](project-docs/EVIDENCE-CAPTURE.md).

**Save page as library** keeps a whole X profile, likes timeline, list or search, a Reddit user or
subreddit, or any webpage via the universal page adapter (`cmmns.page/1`, Schema.org, RSS/Atom, and
JSON data islands) as one folder: each item is saved with its files and `daylight.sidecar/1` note,
collision-free `manifest-*.jsonl` exports track bulk saves with configurable limits, and `index.jsonl`
lists every file's SHA-256. Come back later and it carries on where it stopped. In the unpacked build,
**Scroll to the end** fills it for you, up to a cap. `cmmns case add-library <folder>` adds every post
to a case with its hashes checked. When the subject is a person, the tools show measured and quoted
evidence with links and never label the person. Details:
[project-docs/LIBRARY-CAPTURE.md](project-docs/LIBRARY-CAPTURE.md) and
[project-docs/SIDECAR-FORMAT.md](project-docs/SIDECAR-FORMAT.md).

**Study boards** turn a moodboard or a folder of saves into numbered plates with their source,
author, time and link: a book with running heads and captions, a grid, or a timeline in posted order.
Print it, save it as one web page, or keep it as a folder with a SHA-256 manifest. On the command
line, `cmmns board make Downloads/CMMNS --title "Shore" --layout book --pdf` does the same, and
adds an evidence layout for a case. Details: [project-docs/STUDY-BOARDS.md](project-docs/STUDY-BOARDS.md).

**Convert or compress a file** changes pictures among PNG, JPEG, WebP and AVIF, turns a GIF into MP4
or WebM, makes video smaller as WebM or MP4, and turns sound into Opus. It runs in your browser with no
upload, shows the size before and after, and keeps a hash chain from every copy to the original. On
the command line, `cmmns media convert clip.gif --to mp4` and `cmmns media compress talk.mp4
--max-height 720` do the same with ffmpeg. Details: [project-docs/MEDIA-TOOLKIT.md](project-docs/MEDIA-TOOLKIT.md).

**Block ads and trackers**, off until you turn it on, uses EasyList and EasyPrivacy in your browser's
own blocking engine, with **Allow ads on this site** in the toolbar menu.

## What it sends and keeps

CMMNS reads what the site shows you and requests account details only from the site you
are on. Two features reach further, and only after you turn them on and click: Other coverage reads
the feeds of the outlets you chose, and evidence lookups send the repository names and domains a post
links to GitHub, RDAP and the Internet Archive. Account details stay in your browser for 14 days and
thread history for 60, both adjustable, and **Clear all CMMNS data** removes everything.
Details are in [PRIVACY.md](PRIVACY.md).

## Options

Open the toolbar popup and choose **Options**, or right-click the icon. You can switch it off per
site or pause it everywhere, hide areas of the window, stop automatic reading, set retention, clear
everything, reduce motion and enlarge text.

## Full-ecosystem constellation

The Commons (`HarperZ9/thecommons`, `v3.14.1`, full suite passing) and Daylight (`53,000+` indexed local-first captures) provide local-first archival, provenance, and multimodal study across the full Sovereign Epistemics ecosystem anchored at [harperz9.github.io](https://harperz9.github.io/):

<p align="center">
  <a href="https://harperz9.github.io/">
    <img src="docs/media/ecosystem-showcase.png" alt="Native DirectX 12 and DXR ecosystem exhibit across BuildLang v2.1.0, Superframe v2.1.0, RAW DX12 v7.1.0, The Flywheel v2.3.0, and The Commons v3.13.0" width="100%">
  </a>
</p>

- **Systems, OS, Compilers, and Binary Tools:** [BuildLang v2.1.0 (`HarperZ9/buildlang`)](https://github.com/HarperZ9/buildlang) (`0` open language gaps, `117` certified omniverse kernels, `274+` built author ideas, `N101` multimodal corpus transpiler over `465,147` records, `BuildDB` and `BuildQL` `qdb.exe` at `15.44x` over SQLite, and `32` compiled BuildLang WASM verification modules), BuildOS (Ring -1 UEFI bare-metal OS), BuildSDK (`N109`), Debuild (`N93` and `N95`), BuildUI 2.0, BuildTex, and the `N112` Universal Content-Addressed AST and Merkle Build Bus.
- **Rendering, Physics, Audio, Color, and Games:** [Superframe (The Playground) v2.1.0 (`HarperZ9/superframe`)](https://github.com/HarperZ9/superframe) (`40/40` `0`-ULP renderer modules, `600/600` 5-backend GPU shaders, `N102` Hybrid Voxel and Polygon core), [RAW DX12 v7.1.0 (`HarperZ9/raw`)](https://github.com/HarperZ9/raw) (`583/583` runtime checks), *Low Water* (`N67`), Wave 2 Physical-Model DAW and 8-Engine and 34-Engine Studio (`254/254` tests), Multiphysics Liquid-Sand-Cloth-Layer Engine (`N116`), TypeEngine and Dynamic 3D Accession, Distill, BuildColor, Calibrate Pro, Engine Revival, BRender Archival, and Elder ENB.
- **Frontier Native Models, Science, Finance, and Hardware:** HyperSym-SDM (`N98` and `N104`, `1.799` BPB CPU-only), Rosetta-Iso (`N110`), Quantum 1,024-Qubit Stabilizer and 6D MPS (`N113`), Bio-Cybernetics and Robotics MPC (`N108`), Omnidomain Polymath (`N114`), Corpus Ceiling Harness (`N117`), BuildFinance, BuildOracle, Bio-Research, Crypto-Margins, Verilog RTL and Silicon Synthesis, and WoL-Pi.
- **Verification, Writing, Research, and Knowledge Commons (`33+` Standalone Packages):** [The Flywheel v2.3.0 (`HarperZ9/flywheel`)](https://github.com/HarperZ9/flywheel) (`33` standalone packages, `115/115` Three-Plate Oracle, `durable_log_rag`, `Data Forge`), [Articulate v0.19.1 (`HarperZ9/articulate`)](https://github.com/HarperZ9/articulate) (`17` tools), [Gather v2.6.0 (`HarperZ9/gather`)](https://github.com/HarperZ9/gather), Crucible, Forum, Mneme, Canon, Plexus, Relay, Index, Learn, Library, Accountable-Surface, Coherence-Membrane, Proof-Surface, Model-Provenance-Validator, Repo-Proof-Index, CMMNS (`v3.13.0`), Daylight (`53,000+` captures), Bulletin, [Workspace](https://github.com/HarperZ9/workspace), and Workstation Native Studio (`23` MCP tools).
- **Defensive Security, Anti-Cheat, and Assurance Suite:** BuildAegis (`N139` unified 11-tool protective security engine), Phantom, WARDEN (`59`-module C++ anti-cheat framework, `3,065` tests), Anti-Cheat Sentinel (`N100`), Isomorph, Sofer, Aleph, Array, Seed, and Orca.

## Verified BuildLang Kernels, WASM Bridge V8, Study Pipeline, and RFC 6962 Provenance

- **41+ Pure-OSI `MIT` BuildLang Verification Kernels (`kernels/`, `#134..#139` & BuildAegis N139):** Live coverage of quorum consensus, source audit, citation decay, surge reallocation, accessibility, civic governance, and N139 BuildAegis endpoint/web/IP shield (`buildaegis_cmmns_shield_n139.bld`, `10/10` controls `-1391..-1400`) with `0` third-party runtime dependencies (`CMMNS_REQUIRE_BUILDC=1 node --test tests/buildlang-kernels-n139.test.js`, `0` errors).
- **32-Module Browser and Node V8 WebAssembly Verification Bridge V8 (`#140..#146`, `8da52da`):** Zero-dependency pure-OSI `MIT` WebAssembly loaders (`kernels/wasm-bridge-v3/` through `kernels/wasm-bridge-v8/`, culminating in `32` modules totaling `600.72 KB <= 625 KB` budget, adding Zero-C `(3,5)` Shamir Threshold HSM, `RS(4,2)` RAID-6 self-healing FS, Titan RSI Pareto orchestrator, and Superframe PaletteLight `0`-ULP shader alongside BuildOS v1 and v2, BFT consensus, PQ hybrid KEM, ZK Pedersen Merkle, and RFC 6962 Merkle verifiers) with `0` external npm packages, `0` network calls, and WebCrypto SHA-256 verification before compile.
- **Direct Multi-Site `.mp4`, `.flac`, and Transcript Study Pipeline, Local Relay, and MCP Server (`#148..#152`):** Opt-in `127.0.0.1` explicit-approval workstation bridge (`#148`), live `127.0.0.1` Chrome relay and `accountable-surface` handoff (`#149`), automated post-download `CMMNS -> Gather -> Distill -> Study` read-only dissection hook (`#150`), official Discord Bot slash commands and JSON-RPC 2.0 MCP server (`#151`), and direct multi-site plus YouTube `.mp4`, `.flac`, and `.vtt` fetcher (`#152`, refusing DRM, paywalls, auth gates, and CAPTCHAs fail-closed).
- **Lawful Public-Record CIB RFC 6962 Merkle Provenance (`#133`) and `11/11` OSS Gold Standard:** Deterministic `O(N log N)` Merkle inclusion and consistency proofs (`cmmns provenance cib-verify`, `28/28` proofs) paired with a fail-closed PII firewall, `REUSE.toml` SPDX coverage, DCO sign-off, `SECURITY.md`, `GOVERNANCE.md`, `CITATION.cff`, `codemeta.json`, and FLOSS/fund v1.0.0 `funding.json` (`#131`).

## Peer-Comparison Benchmarks

| Category | The Commons (`v3.14.1`) and `Articulate` Verified Result | Opaque Platform or Cloud Silo Baseline | Reproducible Command |
| :-- | :-- | :-- | :-- |
| Public-Record Merkle Provenance (`cib-verify`) | RFC 6962 `O(N log N)` tree (`28/28` inclusion and consistency proofs) plus fail-closed PII firewall (`< 128 MB` RAM, `< 10 s`) | Cloud C2PA signing vendors require remote API keys, omit PII firewalls, and drop social thread context | `node bin/radar.mjs provenance cib-verify <bundle.json>` |
| In-Browser and V8 Formal Kernels (`wasm-bridge-v8`) | `32` pure-OSI `MIT` BuildLang `.wasm` modules (`600.72 KB`, `0` npm deps, WebCrypto SHA-256 pre-compile gate) | Heavy bundled JS SDKs with hundreds of transitive npm packages and unverified runtime code | `node kernels/wasm-bridge-v8/cmmns_wasm_bridge_v8.test.mjs` |
| Multimodal Study Corpus (`N101` and `#150..#152`) | `465,147` typed `bld_code` records (`168,862` photos, `5,301` videos, `3,135` audio, `287,849` docs) plus `53,000+` Daylight captures and SHA-256 `SOURCE.txt` seals | Manual screenshots, unindexed folders, or `yt-dlp` dumps with zero hash chains or sidecar receipts | `node --test tests/media-fetch-and-study.test.js` |
| Web and AI Surface Audit (`provenance verify`) | Offline check of `agent-card.json`, `llms.txt`, Schema.org JSON-LD, hidden prompt-injection spans, and `engine-receipt/1` | Unchecked scraper ingestion vulnerable to hidden DOM or CSS prompt injection and silent page edits | `node bin/radar.mjs provenance verify <dir>` |
| Reply and Thread Discourse Evidence | `1,800/1,800` tests, local 95% skew intervals, `19,000` ClaimReview fact-checks (`319` outlets), quote lookup (`8/8` placed, `8/11` found), zero telemetry | Opaque platform moderation queues and engagement-sorted feeds with zero auditable receipts | `npm run eval` |
| Local Prose Linting (`Articulate v0.19.1`) | Zero-dependency stdlib CLI (`pip install articulate-writing`), `17` register-adaptive tools (`em_dash=0`) | Cloud grammar extensions uploading drafts to remote servers; black-box AI detectors (`57/75` false positives on human prose) | `articulate check README.md --profile readme --gate` |

| Deep Multi-Modal Digestion (`N151` BuildLang + WASM) | Pure BuildLang `N151` engine (`kernels/cmmns_deep_digestion_n151.bld` + `cmmns_deep_digestion_n151.wasm`, bit-exact PE64 == WASM32 Merkle `619491827`, `12/12` controls, `25.44x` faster than Node.js V8 JS across `16.78M` ops) plus `harrington-tri-channel/1` study digestion | Slow single-threaded JS scrapers saving tiny UI GIFs with zero optical, physical, or negative-space decomposition | `node --test tests/wave5-discord-x-arbitrary-digestion.test.js` |
| BuildAegis Web & IP Shield (`N139`) | 11-tool MIT BuildLang kernel (`buildaegis_cmmns_shield_n139.bld`) certifying endpoint privacy budget (`12.000` bits hardened), `O(N)` web/SSRF/header gates, QIM watermarking, DLP, and RFC 6962 Merkle + ML-DSA-87 (`10/10` controls) | Disconnected scripts with backtracking regex or unsigned logs | `CMMNS_REQUIRE_BUILDC=1 node --test tests/buildlang-kernels-n139.test.js` |

Step-by-step migration guides from cloud C2PA silos, opaque platform moderation, manual archiving, and cloud writing extensions live in [docs/GETTING-STARTED-AND-MIGRATION.md](docs/GETTING-STARTED-AND-MIGRATION.md).

## Verified Architecture and Scope Boundaries

- **Live `origin/main` anchor (`v3.13.0`, `1,809` executed tests passing, `F1`, `G9`, `N49`, `N52`, `N53`, `N101`, `I16`):** Verification runs locally in `O(N log N)` Merkle time on one CPU (`< 128 MB` RAM, `< 10 s` wall clock, zero server telemetry), passing `SIG-058` checks alongside `buildlang`, `superframe`, and `flywheel` in the unified 15-repo SBOM (`100%` of `9/9` governance lane signals covered vs `0%` unverified baselines). Planted negative controls reject corrupted WASM magic, tampered SHA-256 digests, forged Merkle siblings, colluding minority quorums, DRM, paywall, or CAPTCHA URLs, and PII strings fail-closed.

Adapter and measurement boundaries:

- Platform location labels show what the platform reports; VPNs, travel, and regional privacy settings can shift them.
- Local-claim phrasing rules cover English and French; other languages report `no claim` rather than guessing.
- Browser thread analysis inspects the replies rendered by the page in the page's current order.
- On Mastodon, CMMNS activates on an instance only after you click the toolbar button and grant host permission; **Options** lists granted servers and revokes access in one click.
- Live TikTok comment-tree parsing remains unshipped while page/video capture works today; platform DOM changes are tracked by adapter regression fixtures in `tests/`.

## Command line and API

The same rules run on your own files:

```
node bin/radar.mjs analyze saved-thread.html        # a saved X or Reddit thread, thread JSON,
node bin/radar.mjs analyze tweets.js --json         # or your X, Reddit, Mastodon or Bluesky export
node bin/radar.mjs analyze thread.json --bundle out.json
node bin/radar.mjs analyze thread.json --bundle out.json --carrier-safe   # one-time key, day only
node bin/radar.mjs verify out.json                  # check a signed bundle offline
node bin/radar.mjs verify evidence-chain.json       # or an evidence chain saved in the extension
node bin/radar.mjs export evidence-chain.json --profile legal --out dossier --receipt
node bin/radar.mjs media convert photo.png --to webp   # with ffmpeg; writes photo.webp.lineage.json
```

`export` writes a saved evidence chain into a new folder in one of four layouts: `legal` (numbered
exhibits, a chain-of-custody log, cited definitions and verifier steps, as Markdown), `technical`
(W3C PROV and the raw observations), `journalistic` (a write-up with a sourcing note per line, plus
`--reply replies.json` and `--corrections corrections.json`) and `research` (JSON lines with fixed
train, dev and test splits, Croissant metadata and a datasheet). Passing `--receipt` also attaches
deterministic Web Crypto `commons-digest/1` and fail-closed `engine-receipt/1` capture receipts
verified offline by `verify`. Exports hold identifiers, hashes and extracted features, with private
accounts as pseudonyms. A chain that fails its check is refused.

In the extension, the toolbar popup's **Analyse a file** does the same. Code can import
`src/core/api.js`: `analyzeThread`, `analyzeText`, `checkMedia` and `siteInfo` return evidence that
fits `schema/evidence.v2.json`. The API, schema and bundle format are in
[project-docs/INTEGRATION.md](project-docs/INTEGRATION.md).

## Investigate: case folders

`cmmns case` keeps an investigation in one folder with its own git history: each source captured
with its hash, access time and Wayback copy; each claim on a rung (documented, inference, unproven,
contradicted) with its source; the chain from a retelling back to its origin with a word diff per
hop; a timeline with gaps and contradictions flagged; who quoted or replied to whom; ranked leads;
and deleted, edited, sealed and missing records. Exports verify offline.

```
node bin/radar.mjs case init "Harbour sale"     # a new folder, harbour-sale/, with its own git repo
node bin/radar.mjs case add https://example.org/council-minutes --case harbour-sale   # capture, hash, archive
node bin/radar.mjs case claim "The council voted 7-2 to sell" --source S01 --rung documented --case harbour-sale
node bin/radar.mjs case trace C01 --case harbour-sale            # origin, retellings, independent origins
node bin/radar.mjs case export --profile newsroom --case harbour-sale   # signed dossier in exports/
```

`case run <screenshots/ | urls.txt | URL | "a claim">` does all of it with nobody at the keyboard:
it transcribes screenshots, captures and archives every source, proposes claims with their spans,
looks for the primary record behind each one, traces drift, builds the timeline and network, ranks
leads, logs absences, runs the reading and writes the dossier in all three profiles. It resumes
after a crash. A model is optional; without one, rules propose and a person accepts or rejects each
item with `case review`. `case watch` re-checks captures and leads on a schedule you set. The
extension's popup has **Add to case**, which keeps the page's address in your browser for
`case add case-inbox.jsonl`.

Private accounts appear as pseudonyms in every export unless marked public figures, pages behind a
login are never captured, and only the fetches and archive requests you start leave your machine.
The format, pipeline and a test against a hand-built case are in
[project-docs/INVESTIGATE.md](project-docs/INVESTIGATE.md); a worked example is in
[examples/musk-ukraine-case](examples/musk-ukraine-case).

## Develop

```
npm test                 # every test
npm run build            # rebuild src/ext/core.bundle.js from src/core
npm run build:check      # verify double-build SHA-256 bundle reproducibility
npm run ci               # exactly what GitHub Actions runs
npm run package          # dist/cmmns-chrome-<v>.zip, the two Firefox xpis, dist/SHA256SUMS
npm run release          # a signed release folder with a git bundle (key kept outside the repo)
node scripts/serve.mjs   # the fixture thread at http://127.0.0.1:8742/tests/fixtures/thread.html
```

To run from source, load `src/ext` as an unpacked extension. Design notes are in
`project-docs/DESIGN.md`. Icons are drawn by `scripts/render-icons.py` from `assets/icons/`.

## Responsible use and legal

CMMNS distills: it takes material apart into its cleanest measurable parts, each part
sourced and measured, so you can build your own understanding and new work from them. These pages
say how to use it well and where the project stands. Each is a draft awaiting a lawyer's review:
none is in force or part of CMMNS' terms yet.

- [Acceptable use](ACCEPTABLE-USE.md): what it is for, the few uses the project does not support,
  and what happens on a misuse report.
- [Responsible use](RESPONSIBLE-USE.md): verification, reading a record, fair quotation, right of
  reply and source protection, for journalists, researchers and creators.
- [Creators and IP](CREATORS-AND-IP.md): how study and decomposition treat other people's work.
- [Platform capture](PLATFORM-CAPTURE.md): what it reads and saves on each site, and your part under
  each site's terms.
- [Data protection](DATA-PROTECTION.md): who the controller is, every network request in the code,
  and the exemptions for personal, journalistic and research use.
- [Requests from people named or shown](SUBJECT-REQUESTS.md): corrections, objections and removals.
- [Legal notice](LEGAL-NOTICE.md): warranty, liability, no advice, and the project's name.

## Licence

The extension and CLI code are under the [GNU Affero General Public License v3.0 only](LICENSE), and the standalone BuildLang verification kernels and WebAssembly bridges under `kernels/` (`#134..#146`, `40` BuildLang kernels and `32` WASM Bridge V8 modules) are licensed under the OSI-approved MIT License. The data tables, the
definition catalogue, the schemas and the documentation are under
[Creative Commons Attribution 4.0](LICENSES/CC-BY-4.0.txt). `REUSE.toml` maps every file to its
licence, and [THIRD-PARTY.md](THIRD-PARTY.md) lists the parts with their own terms. Contributions
come in under the [Developer Certificate of Origin](CONTRIBUTING.md). Governance is in
[GOVERNANCE.md](GOVERNANCE.md).

If you redistribute CMMNS, including through a browser store, ship `LICENSE.txt` (every
package from `npm run package` includes it), offer the complete source and build scripts for the
exact version, keep the copyright and licence notices, and mark your changes.

The outlet and state tables come from Wikidata (CC0) and the public documents listed in
`data/state-reports.README.md`. The fact-check table comes from the Data Commons ClaimReview feed
(CC BY 4.0), credited to each fact-checker in the window. Hanken Grotesk and JetBrains Mono are under
the SIL Open Font License 1.1.
