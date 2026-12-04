# Agent plan, 2026-12-04 (wave 12: release readiness)

Roadmap workstream E, plus D12 dark mode and the wave 11 leftovers (status.md, Known issues). Protocol, scripts, ports
and report format: `ai_docs/agent-waves.md`. Status: **done** 2026-12-04 (tenth session; see Progress). Decided (owner, 2026-12-04: question 1 "keep in git for now"; questions 2–4 the recommendation;
questions 5–6 not asked, the recommendation taken).

## What we have today (measured 2026-12-04)

- `src/UI/public/data` is 1.1 GB and committed:
  - 605 MB of datasets, 455 MB of place files, 41 MB of overlays, 15 MB of geography;
  - `catalog.json` 1.7 MB, `build-report.json` 2.9 MB, `build-inputs.json` 2.6 MB.

  The git pack is 182 MB, and every dataset rebuild rewrites ~3,200 place files. `data/raw` (4.1 GB) is git-ignored.
- The app reads the data from `APP_CONFIG.dataBaseUrl` (`../data`, the same origin, for both languages).
  `scripts/finish-build.mjs` copies `public/data` into `dist/…/browser/data` once.
- Nine .NET test files read the published data (`RepoPaths`: catalog, specs, localiser, artifact schema, steps). The
  121 e2e tests run against the real data in `dist/`.
- Theme: light only (`styles.scss`: `color-scheme: light`, `--lx-*` tokens, one M3 theme).
  - 15 component SCSS files hold hex colours.
  - `utils/palette.ts` is light-mode only. Its comment says "re-run the palette validator" (the dataviz method).
  - The self-hosted basemap already has a `dark` flavor (`BasemapFlavor`).
  - Charts: `components/charts/echarts-setup.ts` and `echarts-gl-setup.ts`.
- Budgets: only `angular.json` (initial 700 kB warning / 1.2 MB error; component styles 6/10 kB). There is no
  per-page or data budget. The echarts-gl chunk is ~1.8 MB (~450 kB compressed).
- Host (O8) is not chosen. The e2e server (`e2e/static-server.mjs`) answers Range requests. It does not compress and
  sends no cache or framing headers.

## Owner questions (recommendation first; answers 2026-12-04 in bold after each)

1. **Where do data bundles live, and how does a fresh clone get data?**
   - **A GitHub Release asset per data version.** `public/data` gets packed as one `tar.gz`, named by the build's
     `generatedAt`. A committed pointer, `data-bundle.json` (version, URL, SHA-256, bytes, file count), ties each
     commit to its data. `build.sh` fetches and checks the bundle when `public/data` is missing. The owner uploads each
     bundle and untracks `public/data` (`git rm -r --cached`; the history stays as is).
   - Or object storage (R2/S3), with the same pointer and script.
   - Or keep committing until the host is chosen.

   **Answer: keep in git for now.** G writes the pack and fetch scripts and a *proposed* ADR-0039. `.gitignore`
   stays as it is, and nothing is untracked. Moving the data out is a later step that needs only the owner's commands.
2. **What do the tests run against?**
   - **The real data, from the fetched bundle.** The e2e and .NET tests stay as they are; the pointer pins the
     version they run on.
   - Or a small fixture in git: a few datasets and places. Many e2e tests would need rewriting.

   **Answer: the fetched real bundle** (for when the data moves).
3. **Dark mode (D12)?**
   - **Follow the system, with a System / Light / Dark switch in the shell**, remembered in `localStorage` (no
     tracking).
     - The self-hosted basemap switches to its `dark` flavor.
     - Charts and maps re-check the palette in both themes; red still means worse only.
     - Print is always light.
     - PNGs and `/embed/map` follow the page's theme; the embed also takes `theme=light|dark`.
   - Or follow the system only, with no switch.

   **Answer: system + switch.**
4. **Performance budget?**
   - **Failing budgets in e2e.** Per page: JS, CSS and data bytes on first load, request count and time to the
     first map. Each is set at today's measurement + 15 %. Also: the echarts-gl chunk only loads on the 3D tab,
     and the `angular.json` initial budget is tightened to the measured value.
   - Or report the numbers only.

   **Answer: failing budgets.**
5. **Host preparation while O8 is open?**
   - **Host-agnostic:**
     - `tools/host/check-host.sh <url>` checks every rule of roadmap E (Range/206, `/en/`, `/ro/` and the root page,
       gzip/brotli, cache lifetimes, framing);
     - sample configurations for nginx, Caddy and `_headers` hosts;
     - the e2e suite can run against any URL (`E2E_BASE_URL`).

     The script is tested against the local server running the sample headers.
   - Or wait for O8.

   **Not asked; recommendation taken.**
6. **God's Eye zoom while playing?** Zooming changes the level today, which ends the play.
   - **Hold the level while playing** (automatic level paused, with a notice); stopping the play releases it.
   - Or keep ending the play.

   **Not asked; recommendation taken.**

## Phase 0 (main session, ~20 min)

The two large pages each get one owner (N: God's Eye, V: Explore), so phase 0 is small:
1. `./build-test.sh` green on the committed tree.
2. Translation area `theme` (K): an empty `src/locale/theme.ro.xlf`, listed in `angular.json` and in `ai_docs/i18n.md`.
3. `ai_docs/agent-waves.md`: ports 4431–4437 for G, K, N, F, V, H and S.
4. `tools/agents/wave-clone.sh <scratchpad>/wave12 G K N F V H S`. Write one brief per agent (common + own), then
   launch K and N on Opus, and G, F, V, H and S on Sonnet.

## Agents

| Agent | Model | Task | Owns | Port |
|---|---|---|---|---|
| **G**, data bundle tooling (O7, prepared) | Sonnet | Question 1: data stays in git. `tools/data/pack.sh`: `public/data` → `locatrix-data-<version>.tar.gz` plus `data-bundle.json` (version from the report's `generatedAt`, SHA-256, bytes, file count, a URL field for the owner to fill). `tools/data/fetch.sh <pointer> [--from <file or URL>]`: download or copy, verify the SHA-256, unpack atomically (temp dir, then rename) into `public/data`; refuses to overwrite a non-empty `public/data` without `--replace`. `tools/data/refresh.sh` for the owner's scheduled job: weekly basemap, `build --changed`, then pack. It prints the upload command and never runs `gh`. **Proposed** ADR-0039 (data bundle): what moves, the pointer, the owner's steps (`git rm -r --cached`, `.gitignore`, upload), the tests on the fetched bundle (question 2). No change to `.gitignore` or `build.sh`. **Acceptance:** pack → fetch into an empty temp dir → `diff -r` identical; a wrong SHA-256 exits non-zero naming the file; `shellcheck` clean if installed | `tools/data/*`, ADR-0039 (proposed), `ai_docs/database.md` and `build-and-run.md` lines (as Doc lines) | 4431 |
| **K**, dark mode (D12) | Opus | `services/theme.service.ts` (system/light/dark, `localStorage`, `color-scheme` on `html`); a switch in the shell; an M3 dark theme; `--lx-*` dark values; the 15 SCSS files' hex colours moved to tokens. In `palette.ts`: dark variants of the chart chrome and ramps, checked with the dataviz validator; rating colours checked on the dark surface and basemap, red only for worse. Map: the basemap's `dark` flavor in dark mode (`basemapsAt`), dark boundaries-only background and outlines. ECharts dark theme. Print stays light; PNGs and `/embed/map` follow the theme, plus `theme=` on the embed. **e2e:** axe colour contrast in dark on every page; the switch persists across a reload | `services/theme*`, `styles.scss`, every `*.scss` except the print styles, `utils/palette.ts`, `utils/basemap-style.ts`, `environments/basemaps.ts`, `components/charts/echarts-setup.ts`, the shell's switch, `theme.ro.xlf`, `e2e/dark-mode.spec.ts` | 4432 |
| **N**, God's Eye leftovers | Opus | `selectedId` and the period ignore God's Eye's own URL echo (Explore's `written`/`fromOutside` pattern, `ai_docs/web-views.md`). Question 6: the level is held while playing. **e2e:** per inhabitant on God's Eye; a per-km² play; quick keyboard N then P on God's Eye | `gods-eye.component.ts/html`, its url-state utils, `gods-eye.ro.xlf` lines, `time.ro.xlf` (own ids), `e2e/gods-eye.spec.ts`, `e2e/per-capita.spec.ts` (God's Eye block) | 4433 |
| **F**, performance budget | Sonnet | `e2e/performance.spec.ts` with `e2e/performance-budget.json`. Per page (Dashboard, Explore, God's Eye, place page, Analytics, Datasets, About, embed): JS, CSS and data bytes (from responses), requests, DOMContentLoaded and the first map `idle`. Budgets per question 4. Checks that echarts-gl is not fetched outside the 3D tab. Tightens `angular.json` budgets. Reports every measurement, raw and gzip-equivalent (the e2e server does not compress). Writes no app code; any fix proposal goes in the report | `e2e/performance*`, `angular.json` budgets | 4434 |
| **V**, view and export polish | Sonnet | Change map: the flag legend keyed by flag and period. Notes and counts pluralised ("1 place"). The About page's per-inhabitant wording: the level's year, else the place's latest earlier, in its tooltip and CSV row. Image export: a height cap for tall cards (scaled, said in the footer); table headers that don't break mid-word; no repeated period in the correlation title. Explore's category filter and drill-down tab go in the URL. The dashboard's "coverage" relabelled to what it counts. **e2e:** per inhabitant in Explore's drill-down | `utils/value-view-change.ts`, `value-view-per-capita.ts` (texts only), `utils/image-credits.ts`, `components/image-export/*`, `explore.component.ts/html` and its url-state, `about` page, `dashboard` texts, their `.ro.xlf` lines, `e2e/change-map.spec.ts`, `e2e/per-capita.spec.ts` (Explore block), `e2e/explore.spec.ts` | 4435 |
| **H**, host preparation | Sonnet | `tools/host/check-host.sh <base-url>`: curl checks for every roadmap E host rule. That means `/`, `/en/`, `/ro/` and a deep link; Range → 206 with `Content-Range` on a `.pmtiles`; gzip/br on `catalog.json`; `immutable` on hashed JS and `no-cache` on `index.html`; `frame-ancestors *` on `/…/embed/*` and `'self'` elsewhere. `Documentation/Hosting.md`: nginx, Caddy and `_headers` samples. `static-server.mjs --headers <file>` applies a `_headers` file, so the script is tested locally. `E2E_BASE_URL` in `playwright.config.ts` skips the local server. No CI files | `tools/host/*`, `Documentation/Hosting.md`, `e2e/static-server.mjs` (option only), `playwright.config.ts` (base URL only) | 4436 |
| **S**, pipeline release checks | Sonnet | The flood "valid until" warning re-evaluated on every build, also when the flood steps are kept (IGSU package expires 2027-02-24). Changelog `removed` fires when a builder is gone. Each with a unit test; a no-change `build` stays byte-identical apart from the report | `Pipeline/` (keep and changelog), `Publishing/Changelog*`, flood validity code, tests | 4437 |

Overlaps, merged by hand:
- K and V: V's export changes vs K's theme in the export footer. K reads the theme, V lays out; merge V, then K.
- K and N/V: K edits the pages' SCSS only, never their `.ts`. N and V touch no SCSS. If a page needs a class for the
  theme, the agent lists it under "Doc lines" for the main session.
- G and H: both touch docs on serving data. G owns `ai_docs/database.md` and `build-and-run.md` lines; H owns
  `Documentation/Hosting.md`.
- F's budgets are measured before K and N's changes; the main session re-measures after the merge and sets the final
  numbers.

Merge order: S, G, H, N, V, K, F.

## Rules

As in `ai_docs/agent-waves.md`, plus:
- Never `git rm`, never `gh release`, never upload. G prints the owner's commands; the owner runs them.
- No new npm or NuGet package without a licence check (stop and report). No Lighthouse package: F measures with
  Playwright.
- Colours: red only for worse, in both themes; grey for no data; text always with the colour.

## Acceptance

- `pack.sh` then `fetch.sh` restores `public/data` byte for byte. ADR-0039 is proposed with the owner's steps to move
  the data out.
- Dark mode follows the system and the switch on every page; axe passes in both themes; print stays light.
- Per-page budgets fail the e2e suite when exceeded; echarts-gl loads only on the 3D tab.
- `check-host.sh` passes against the local server with the sample `_headers`.
- God's Eye and Explore ignore their own URL echo. The wave 11 leftovers above are closed or re-listed with a reason.
- `./build-test.sh` green; `npm run i18n:missing -- --strict` green; a no-change `build` keeps every step.

## Progress

- 2026-12-04: planned and decided (tenth session, after wave 11 was committed).
- 2026-12-04 (tenth session), phase 0: `theme.ro.xlf` (listed in `angular.json`, `ai_docs/i18n.md`), ports in
  `ai_docs/agent-waves.md`. `./build-test.sh` green: .NET passed, web 87 files / 692 tests, i18n 1094/1094, e2e 121
  passed + 1 skipped. Clones by `wave-clone.sh` (53 s). `wave-clone.sh` now takes `agent:port` (it printed wave
  11a's ports for reused letters). Briefs: the session scratchpad `briefs12/` (common + one per agent). K and N
  launched on Opus; G, F, V, H and S on Sonnet, all at once.
- 2026-12-04 (tenth session), the wave: finished in order H (4 min), G (6), F (7), V (13), S (13), N (24), K (35).
  Each agent's own checks passed in its clone. Merged as they reported (H, G, F, V, S, N, K; their files hardly
  overlapped, so the planned order S, G, H, N, V, K, F changed nothing).
  - Conflicts: 3. `e2e/per-capita.spec.ts` (V's Explore block + N's God's Eye block, both kept); `image-export` and
    `image-credits` (V's height cap + K's theme inks, both kept).
  - Main-session fixes: God's Eye's overlay legend swatches and icons and About's colour swatches drawn through
    `themedColor` (K's doc lines; `ink()` accepts null on God's Eye); the map's N/P now step from the last requested
    place until the page passes it back (`stepRequested`; N's open race), with a spec.
  - Budgets: `angular.json` initial 664.29 kB after K and N → warning 680 kB, error 720 kB. The first full run failed
    the dashboard budget (JS 800,378 B vs 755,117): `build-test.sh`'s rebuild after `npm ci` split the chunks
    differently from the build the budget was measured on (reproduced twice alone, so not timing). Regenerated from
    that build: 10/10, then 18/18 with `--repeat-each=2`.
  - Real tree: plain `build` 15 min 11 s (141 ran once: S changed `Pipeline/`; slower than wave 11's 6.5 min under
    agent load), then 23.7 s (139 kept, 2 ran as before; `build-inputs.json` byte-identical). Changed data:
    `build-report.json`, `build-inputs.json`, `places/RO/.state.json` only. The flood validity line now prints on kept
    steps: "valid until 2027-02-24 (82 days from 2026-12-04)".
  - `./build-test.sh` green: .NET 789/789, web 90 files / 737 tests, i18n 1108/1108, e2e 143 passed + 2 skipped.
  - Measured by agents: data bundle 204,337,130 B packed / 1,169,098,371 B unpacked, 4,108 files, pack 52 s, fetch
    6.4 s, reproducible SHA-256; `check-host.sh` 23 PASS / 2 SKIP against the sample `_headers`; dark palette ≥ 3:1 on
    #191919; N-then-P on God's Eye 10/10 with the fix (2/10 failed without).
