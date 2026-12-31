# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A single-page personal portfolio site for `axisrow` (Python engineer). It is a **fully static site** — plain `index.html` + `styles.css` + two hand-written JS files, no framework, no bundler, no build step. Deployed to GitHub Pages from the repo root (`https://axisrow.github.io/`).

The only `node` involvement is the test suite; the site itself ships the `.js`/`.css` files verbatim with cache-busting query strings in `index.html` (e.g. `main.js?v=api-v2-final`, `styles.css?v=ambient-fields-2`). **Bump those version strings when you change the corresponding file** so visitors don't get a stale cached copy.

## Commands

```bash
npm test          # syntax-checks main.js + effect-skins.js, then runs the smoke tests
node --test       # run only the tests in tests/
```

There is no dev server, lint, or build. To view locally, open `index.html` directly or serve the dir (`python3 -m http.server`). The animated effects need the external Demoscene library (see below), which won't be present over `file://` — the page falls back to static frames by design.

## How the smoke tests constrain the markup

`tests/site-smoke.test.mjs` is the guardrail for this repo. It runs `main.js`/`effect-skins.js` inside a `vm` sandbox with mocked DOM and **asserts on the source text of `index.html`, `main.js`, `effect-skins.js`, and `styles.css` via regex**. Many tests pin exact substrings — when editing those files, expect to need test updates in lockstep. Key invariants enforced:

- **Section order is fixed**: `hero → stars → projects → opensource → experience → about → contact`. Don't reorder.
- **Exactly seven** `data-effect` canvases exist, pinned in document order: `metaballs` (hero), `starfield` (stars), `plasma` (projects), `mandelbrot` (opensource), `feedback` (experience), `rotozoom` (about), `copperBars` (contact). Forbidden: GSAP, ScrollTrigger, vendor bundles.
- **Open Source proof field**: asymmetric R1 grid (`minmax(360px,0.38fr) minmax(0,0.62fr)`), exactly 4 `proof-row` entries. The `mandelbrot-proof-fallback.jpg` must be a real JPEG > 40 KB (rendered fallback). `og.png` must be 1200×630.
- **Effect-skins palettes are single-source-of-truth**: each theme color hex may appear exactly once; all three effects share one frozen `appearance`. Overriding `appearance` per-effect throws at runtime (`assertNoLocalAppearance`). Theme + exact palette + field/runtime constants are pinned.

## Architecture

### Effect rendering pipeline (the non-obvious part)

The visual accents (metaballs hero, plasma projects, mandelbrot open-source) are **not** self-contained. `main.js` is a loader/orchestrator that dynamically fetches an external library:

1. Reads the base URL from `<meta name="demoscene-base">` (default `/demoscene_classics/dist`, pointing at a sibling GitHub Pages repo `axisrow/demoscene_classics`).
2. `fetch`es `manifest.json`, validates `apiVersion === 3`, then injects the versioned bundle (`?v=manifest.version`) via a `<script>` tag.
3. Verifies `window.Demoscene.{metaballs,plasma,mandelbrot}` are functions (API v2 contract); otherwise falls back.
4. `mountEffects()` wires each `<canvas data-effect>` to its factory plus per-effect options from `effect-skins.js`.

`effect-skins.js` exposes `window.PortfolioEffectSkins.create(theme, mobile, overrides?)` — a pure, deeply-frozen config factory. **All appearance (colors) is derived from a shared theme palette; per-effect `appearance` is forbidden.** Motion/render/field tuning differs by effect and by mobile vs desktop. This file is imported before `main.js`.

### Playback budgeting & resilience

`main.js` never lets animation block the page:
- **Concurrency cap**: at most 2 animated scenes run on desktop, 1 on mobile (`syncEffectPlayback`), chosen by highest `intersectionRatio`. Off-screen / hidden-tab scenes stop.
- **Reduced motion** (`prefers-reduced-motion`) and any **CPU-only mandelbrot fallback** (`controller.getStats().backend === "canvas2d"`) force `staticOnly` → a single `renderOnce(0)` frame, no animation loop.
- **Graceful degradation**: any failure (manifest fetch fails/bad version/bundle error/missing effects) adds the `demoscene-fallback` class on `<html>` and warns; the page stays usable. CSS/JS touch `demoscene-ready`, `demoscene-reduced`, `demoscene-fallback`, `effects-changing` classes.
- Effects **remount** on theme toggle and on mobile/reduced-motion media-query changes (debounced 180 ms).

### Data sync (Jinja templates in this repo)

Daily commits like `bot: sync portfolio projects and stars` come from the sync
scripts **tracked here** in `profile/sync/`, run by `.github/workflows/publish.yml`
(`generate.py` renders the templates → `build_pages.py` splices them in). It
rewrites two blocks inside `index.html`:

- The **`<!-- PROFILE:STARS:START -->` / `:END -->`** block — regenerates the SVG cumulative-stars chart from `stars-history.json` (daily entries since `start_date`, opening balance model, forks excluded). The chart's endpoint total + the `<desc>`/`<title>` and the "★ YYYY-MM-DD" caption are derived from this data. The same card has a second tab, the merged-PR timeline, rendered from `profile/data/pr-stats.json`; without that dataset there is no tab.
- The **`<!-- PROFILE:PROJECTS:START -->` / `:END -->`** block — project cards grouped by theme with live star counts.
- The **`<!-- PROFILE:CONTRIBUTIONS:START -->` / `:END -->`** block — the verified PR counter (merged / closed without merge by period, link to the timeline, label triage, collapsed hour histogram) rendered from `profile/data/pr-stats.json`, followed by the full merged-upstream registry.

**Editing inside those markers: change the template, not just `index.html`.**
`apply_site_fragments.replace_marker()` replaces *everything* between
`START`/`END` with a fresh render of `profile/sync/templates/{stars,projects,contributions}.html.j2`,
so markup added only to `index.html` survives until the next daily sync and then
silently disappears. Both effect canvases that live in marker-managed sections
(`starfield` in stars, `plasma` in projects) are declared in the templates and
mirrored into `index.html`; keep the two byte-identical or the next sync produces
a spurious diff. `profile/tests/test_site_sync.py` and `tests/site-smoke.test.mjs`
pin both sides.

A few hero/stat values are **manually maintained**, not bot-driven: the `data-target`/inline numbers for `stars_earned`, `merged_upstream_prs`, `starred_projects` (hero `<dd>`, Open Source summary, Experience bullets). When editing the bot-managed blocks, preserve the `PROFILE:*:START/END` markers exactly — the smoke test asserts each appears exactly once. `stars-history.json` is the data source of truth for the star chart, `pr-stats.json` for the timeline.

**PR counter dataset.** `profile/sync/pr_stats.py` is the single collector behind the counter block. It rebuilds `profile/data/pr-stats.json` daily from public repositories only — the portfolio cards (every closed PR, any author) and the repositories of the merged upstream registry (PRs by the handle) — and `generate.py` derives every number from that one file, so the counter, the period table, the timeline, the label triage and the hour histogram cannot disagree. A PR is merged exactly when GitHub reports `merged_at`; a registered upstream merge counts only while GitHub still confirms it in a public repository, so run `pr_stats.py` after `discover_contributions.py` (which adds public repositories only); triage uses official GitHub labels only. Any API failure keeps the committed snapshot and the page keeps showing it under its own date; a missing or unreadable file renders as unknown, never as zero.

**Merged-PR timeline.** `pr_stats.day_timeline()` turns the same rows into one value per UTC+8 calendar day, zeros included, from the first merge to the snapshot day. `summarize()` first drops repeated rows and rows outside the dataset's public `scope`, and logs only how many. Night is the fixed reporting interval 02:00–08:00 Asia/Shanghai (`NIGHT_START`, `NIGHT_STOP`); never describe it as sleep or as hours worked. In `main.js` both charts share `chartFrame`, `drawFrame` and `chartOverlay`. `initTimeline` reads the series from the `data-*` attributes of `.pr-scroll`, a native horizontal scroller whose `scrollLeft` stands for the first visible day. Keep `transition-property: none` on `.pr-track` and `.pr-stage`: the reduced-motion rule gives everything a 0.01 ms transition, so a track that has not reached its new width yet would clamp the scroll position to 0. `tests/pr-timeline.test.mjs` recounts every expected number from the dataset, so new data needs no test change.

**Public only.** The dataset also decides what the contribution list and the profile README may show: `contributions_registry()` renders and counts only the registry entries the dataset confirms as merged in a public repository. Every other entry stays in `projects.json` and appears as a count, never with its repository, number or title — do not print those in sync logs either (the publish log is public). Without a dataset nothing is confirmed and the list stays empty. Never name what is not confirmed in a sync log: the publish log is public. A refusal raised by the sync itself is a `github.SyncRefused` with a message that is safe by construction and says what to do — `github.describe(error)` quotes it; any other failure is reported by exception type and HTTP status only. An invalid registry is rejected by entry position, and `generate.py`, `pr_stats.py` and `discover_contributions.py` end an uncaught error with one sanitized line.

**Known blocker — the raw registry.** `profile/projects.json` still holds the entries GitHub does not confirm, with repository, number and title, and the daily publish re-commits and pushes that file to `main` whenever a generated file changes. Nothing renders those entries and they never reach the Pages artifact, but the raw registry keeps being republished with each such commit. Removing them is an owner decision; do not delete or rewrite history for it.
