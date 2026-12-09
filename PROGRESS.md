# Progress

Autonomous build log. One section per phase: plan, what was done, check results, decisions, open issues.

## Setup

- Repo cloned (empty), `PLAN.md` and `CLAUDE.md` copied in and committed.
- Git identity set repo-locally to `40is40inos <40is40inos@users.noreply.github.com>` (no global identity was configured; noreply keeps the real email private).
- Phase 0 captures were missing, so synthetic fixtures were generated:
  - `fixtures/lhm-sample.synthetic.json`: LHM `/data.json` tree for i5-14600KF + RTX 5070 + MSI Z790 (NCT6687D) + RAM + NVMe, comma decimals (`"71,0 °C"`). One unplugged fan shows `"-"`. The NVMe node uses the older LHM format (no `SensorId`/`Type`/`HardwareId`) to exercise the fallback ID path.
  - `fixtures/presentmon-sample-v1.synthetic.csv` (`MsBetweenPresents`, `TimeInSeconds`) and `fixtures/presentmon-sample-v2.synthetic.csv` (`FrameTime`, `CPUStartTime`), ~20 s of a CS2-like load each.
  - **Action for you:** replace them with real captures (`fixtures/lhm-sample.json`, `fixtures/presentmon-sample.csv`). Sensor names in real LHM output may differ (e.g. `CPU Core #1` vs `P-Core #1`); KPI matching uses regexes, so check the Live page after swapping.

### Repo-wide decisions

- Clone lives at `Angular pc monitor/Angular-pc-performance-dashboard/` (inside the spec folder, so the session can open it).
- `shared/` is consumed as TypeScript source (package `exports` → `src/index.ts`): no build step, one source of truth for agent + web. Pure logic (LHM parser, PresentMon parser, FPS stats) lives there so the web demo mode can reuse it.
- Agent is bundled with esbuild to one `agent/dist/main.js`; dev uses `tsx watch`. Reason: lets the agent import `shared` source without a separate build or `.ts` import extensions.
- One root ESLint flat config + `prettier --check` in `npm run lint`.
- PRs are merged with merge commits (not squash) to keep the small per-step commits in `main`.

## Phase 1: Agent, live sensors

### Plan

- Root: npm workspaces, `tsconfig.base.json`, ESLint + Prettier, `.github/workflows/ci.yml` (lint, typecheck, test, build on push/PR).
- `shared/src`: `types.ts` (SensorReading, SensorType, AgentStatus, StreamEvent, HealthResponse), `lhm.ts` (`parseLhmValue`, `flattenLhm`) + tests first against the fixture.
- `agent/src`: `config.ts` (env), `lhm-poller.ts` (poll loop, stale + exponential backoff, never throws), `stream-hub.ts` (SSE clients, heartbeat, cleanup on close), `server.ts` (Fastify app factory, `/api/health`, `/api/sensors`, `/api/stream`), `main.ts` (binds `127.0.0.1:8090`).
- Tests: parser (fixture, comma/dot decimals, missing values, fallback IDs), poller (backoff + stale using a fake fetch), routes via `app.inject`.

### Done

- npm workspaces (`shared`, `agent`), TypeScript 6.0 (Angular 22 requires `>=6.0 <6.1`), ESLint flat config (typescript-eslint strict + stylistic), Prettier defaults, GitHub Actions CI.
- `shared`: API types, `parseLhmValue` (any locale, last separator = decimal), `flattenLhm` (SensorId when present, otherwise `/hardware/group/name` slug path; type from `Type` or group name).
- `agent`: `LhmPoller` (1 s poll, 2 s timeout, stale + backoff `interval × 2^failures` capped at 30 s, never throws), `StreamHub` (SSE fan-out, 15 s heartbeat, `retry: 2000`), Fastify routes `/api/health`, `/api/sensors`, `/api/stream`, bound to `127.0.0.1:8090`.
- Dev helper `npm run fake-lhm -w agent`: serves the fixture on :8085 with jitter, so the agent can run without LHM.

### Checks

- `npm run lint` ✅ · `npm run typecheck` ✅ · `npm test` ✅ (shared 24 passed + 1 skipped until the real fixture exists; agent 6 passed) · `npm run build` ✅
- Manual: built agent with no LHM → `/api/health` reports `stale`, no crash; with fake LHM → `live`, 100 sensors.

### Decisions

- `SensorType` adds `other` to the plan's 7 types (control %, throughput, current). Reason: keep every LHM sensor visible without pretending it's a known type.
- Missing values stay as readings with `value: null`; unit falls back to a default per type. Reason: the UI can show "—" instead of the sensor vanishing.
- Snapshot events are sent on every poll, including stale ones, carrying the last known readings. Reason: the UI learns about `stale` from the same stream.
- Health/sensors return 200 even when stale (status is in the body). Reason: the agent itself is healthy; LHM is the dependency that's down.
- No `/api/sensors` schema validation: output only, typed by `shared`.

### Open issues

- Real LHM sensor naming for the 14600KF is unverified (synthetic uses `P-Core #n` / `E-Core #n`).

## Phase 2: Web MVP, live view

### Plan

- `ng new` (Angular 22.3, zoneless, Vitest, SCSS) into `web/`, joined to the workspaces; root ESLint gets angular-eslint (TS + templates); root `dev` script runs agent + web.
- Angular Material (M3 dark theme) shell: toolbar with connection indicator, side nav. Nav items are added as their phase lands (only Live now), instead of placeholder pages.
- `core/telemetry`:
  - `TelemetrySource` (abstract class as DI token) with `SseTelemetrySource` (EventSource → Observable, reconnect with backoff when the browser gives up) and `DemoTelemetrySource` (replays the LHM fixture with jitter, no agent needed; enabled by `?demo=1`, remembered in sessionStorage).
  - `telemetry.reducer.ts`: pure reducer (connection, status, readings map, 5-min ring buffer). Tests first.
  - `TelemetryService`: `toSignal(events.pipe(scan(reducer)))` + `computed` selectors `readings`, `history`, `connection`.
  - `kpis.ts`: auto-detects the 11 KPI tiles from sensor names/IDs with regexes, default thresholds. Tests first against the fixture.
- `shared/ui`: `KpiTile` (input()s, level shown by color + text), `TimeSeriesChart` (ngx-echarts, lazy-loaded tree-shaken ECharts).
- `features/live/live-page.ts`: tiles grid + 3 rolling charts (temps, clocks, power); `effect` puts CPU temp in the tab title.
- Tests: reducer, KPI resolver, KpiTile, Live page with a fake source.

### Done

- Angular 22.3 app in `web/` (zoneless by default, Vitest, SCSS, Material M3 dark theme), joined to the workspaces. Root `npm run dev` runs agent + web (concurrently); `npm run dev:demo` runs web only.
- `TelemetrySource` (abstract class token) → `SseTelemetrySource` / `DemoTelemetrySource`, picked in `app.config.ts` from `DEMO_MODE`.
- `TelemetryService`: `toSignal(source.connect().pipe(scan(telemetryReducer)))` + `computed` views (`readings`, `history`, `connection`, `lastUpdate`, `kpis`).
- Live page: 11 KPI tiles (auto-detected by regex, threshold colours + text), 3 rolling 5-minute charts, CPU temp in the tab title via `effect`.
- Agent: heartbeat is now a named `ping` SSE event every 5 s.

### Checks

- `npm run lint` ✅ · `npm run typecheck` ✅ (`ngc --noEmit` checks templates too; verified it catches a template error) · `npm test` ✅ (shared 24 + 1 skipped, agent 6, web 28) · `npm run build` ✅ (initial bundle 416 kB raw / 105 kB gzip; ECharts is a lazy chunk)
- Manual (browser): demo mode renders tiles + charts; fake LHM → agent → dev proxy → SSE renders live data; killing the agent shows "Agent offline" within ~12 s; restarting it reconnects by itself.

### Decisions

- State is one reducer folded with `scan` and exposed through `toSignal`, not a `linkedSignal`. Reason: a lazily computed signal would skip snapshots that arrive while nothing reads it (e.g. while on another page), leaving gaps in the history.
- History window is time-based (last 5 min by timestamp), not a fixed count. Reason: stays correct if the poll interval changes (Phase 5).
- Client watchdog: no event for 12 s → `down` + reconnect. Reason: found in manual testing that the dev proxy keeps the browser's connection open after the agent dies, so `EventSource` never errors.
- Demo replay jitters the single LHM snapshot with a per-hardware sine wave. Reason: one fixture snapshot is all Phase 0 gives; correlated waves look like a real load.
- Fixtures are copied into `web/public/demo/` by a `prestart`/`prebuild` script (gitignored). Reason: Angular only serves assets inside the project root.
- `@pc-dash/shared` is excluded from Vite pre-bundling (`angular.json` → `serve.prebundle.exclude`). Reason: the pre-bundler can't resolve extensionless TS imports in a source-only package.
- No icon font: one inline SVG for the menu button. Reason: no CDN request from a local tool, no extra dependency.
- Nav items appear as their phase lands (Live only for now).
- `.prettierrc.json` only adds the `angular` parser for templates; everything else is Prettier defaults (double quotes).

### Open issues

- KPI patterns are verified only against synthetic names; check the Live page with the real capture.

## Phase 3: Persistence and History

### Plan

- `agent/src/db.ts`: `node:sqlite` (WAL), tables `sensors` (integer key ↔ sensor id + metadata), `samples` and `samples_1m` (`(sensor, ts, value)`, `WITHOUT ROWID`, PK `(sensor, ts)`).
- `agent/src/sample-store.ts` (tests first, in-memory DB): `write(readings)` in one transaction per poll; `maintain(now)` rolls raw rows older than 24 h into 1-minute averages and deletes 1-minute rows past retention (7 d); `history({ids, from, to, step})` aggregates both tables into `step` buckets; `sensors()`.
- Routes: `GET /api/history?sensors=a,b&from&to&step` (JSON-schema validated, step raised so a series has ≤ 2000 points), `GET /api/history/sensors`. Types in `shared`.
- Web:
  - `features/history/history-page.ts`: query params (`sensors`, `range`, `from`, `to`) bound to `input()`s with `withComponentInputBinding`; `httpResource` for sensors and history; one zoomable chart per unit; range presets + custom date range; CSV export (`history-csv.ts`, tested).
  - Demo: `demoApiInterceptor` answers `/api/history*` from the fixture so History works without the agent; fixture loading moves to a shared `DemoData` service.

### Done

- Agent: `node:sqlite` store (`db.ts`, `sample-store.ts`), writes each fresh live poll in one transaction, maintenance every 5 min (raw > 24 h → 1-minute averages; 1-minute rows > 7 d deleted). `GET /api/history` (JSON-schema validated, ≤ 20 sensors, ≤ 2000 points per series), `GET /api/history/sensors`. Config: `DB_PATH`, `RAW_HOURS`, `RETENTION_DAYS`.
- Web: History page (`features/history/`): sensor picker grouped by hardware, presets 1h/6h/24h/7d + custom date range, one zoomable chart per unit, Refresh, CSV export. URL holds all state.
- Demo: `demoApiInterceptor` answers `/api/history*` from the fixture; `DemoData` loads fixtures once (via `HttpBackend`, so no interceptor recursion).

### Checks

- `npm run lint` ✅ · `npm run typecheck` ✅ · `npm test` ✅ (shared 24 + 1 skipped, agent 18, web 35) · `npm run build` ✅ (initial 124 kB gzip; History chunk 57 kB gzip)
- Manual (browser): demo History for 1h/24h; real agent + SQLite after 20 s of polling; custom date range picks a day and lands in the URL.

### Decisions

- Retention interpretation: raw rows live 24 h, then become 1-minute averages; 1-minute rows are deleted after 7 d (`RETENTION_DAYS`). Reason: PLAN says "downsample after 24 h; delete after 7 days"; keeping raw _and_ minute rows for 7 days would store everything twice.
- History buckets are averages only (no min/max band). Reason: enough for the chart and CSV; can be added later.
- Sensor list for the picker comes from the DB (`/api/history/sensors`), not the live snapshot. Reason: History must work when LHM is down.
- Default selection (CPU package + GPU temp) uses a `computed` with a custom `equal`. Reason: it derives from KPIs that recompute every second; without `equal`, `httpResource` would refetch every second.
- `provideNativeDateAdapter()` is a component provider of the History page. Reason: keeps it in the lazy chunk.
- Demo history stretches the live wave (one bucket = 0.3 s of it). Reason: sampling the 9 s wave every 5 min aliased into noise.
- Date inputs use `(dateChange)` events, not a form: two values and no validation. Signal Forms come in Phase 5 (Settings), where there is real validation.

### Open issues

- Disk use: ~150 sensors × 1 row/s ≈ 13 M raw rows/day (~250–400 MB with the PK index) before rollup. Fine for a gaming PC; a sensor allowlist would cut it if needed.

## Phase 4: FPS sessions

### Plan

- `shared`: `presentmon.ts` (streaming CSV parser; columns read from the header; frame time = `FrameTime` (early 2.x) or `MsBetweenPresents` (1.x and current 2.x); `NA` rows skipped), `fps-stats.ts` (avg FPS = frames / duration; 1% / 0.1% low = 1000 / p99 / p99.9 frame time; p50/p95/p99; histogram). Tests first against both fixtures. Session/FPS types + new SSE events.
- `agent`: `presentmon-runner.ts` (spawn with `--process_name X --output_stdout --session_name pcdash --stop_existing_session --terminate_on_proc_exit --no_console_stats`; access-denied / missing-exe detection; never throws), `session-recorder.ts` (one session at a time, frames buffered and written per second, live FPS event each second, stats on stop from the dominant swap chain), tables `fps_sessions` + `frames`. Routes: `POST /api/sessions/start|stop`, `GET /api/sessions`, `GET /api/sessions/current`, `GET /api/sessions/:id`, `PATCH /api/sessions/:id` (tag, notes). Spawn is injected so tests use a fake child process fed from the fixtures.
- `web`: `features/sessions/`: list page (start/stop form, live FPS, clear error for missing rights, table), detail page at `/sessions/:id` (route param as `input()`): `FrameTimeChart` (165 Hz reference line), `FpsHistogram`, temps/clocks/power for the same window, all on one synced x-axis (ECharts group), heavy charts in `@defer (on viewport)`. Demo interceptor serves two sessions built from the two PresentMon fixtures.

### Done

- Shared: streaming `PresentMonParser` (v1 `MsBetweenPresents`, v2 `FrameTime`, header found after status text, `NA` skipped), `computeFpsStats`, `fpsHistogram`, `dominantSwapChain`, `PROCESS_NAME` rule; session types and `fps` / `session` SSE events.
- Agent: `SessionRecorder` spawns PresentMon (injected `spawn`), writes frames once per second, sends live FPS each second, computes stats on stop. Tables `fps_sessions` + `frames`. Routes `GET /api/sessions`, `/current`, `/:id`, `PATCH /:id`, `POST /start`, `POST /stop`. Abandoned sessions (agent killed mid-recording) are closed on start-up.
- Web: Sessions page (Signal Forms start form, Start/Stop, live FPS, agent errors, past-sessions table); session detail `/sessions/:id` (stats, tag/notes form, frame-time chart with 165 Hz line and zoom, FPS histogram, temps/clocks/power for the same window; all time charts share an x range and an ECharts group; histogram and hardware charts in `@defer (on viewport)`).
- Demo: the interceptor serves sessions built from the PresentMon fixtures (real capture too, when present); tag edits stay in memory; Start answers 503 "needs the agent".

### Checks

- `npm run lint` ✅ · `npm run typecheck` ✅ · `npm test` ✅ (shared 39 + 2 skipped, agent 26, web 47) · `npm run build` ✅ (initial 578 kB raw / 135 kB gzip; sessions chunks 11 kB + 3 kB gzip)
- Manual (browser): demo list → detail → save notes; form validation (required, `.exe` pattern) and the demo 503 message; real agent without PresentMon shows "PresentMon not found at … set PRESENTMON_PATH".
- Not tested: a real PresentMon recording (needs your PC, a game, and admin or Performance Log Users rights).

### Decisions

- Runner merged into `session-recorder.ts` (no separate `presentmon-runner.ts`). Reason: the spawn/parse/flush code is ~100 lines; one class is easier to test with the fake child.
- Frame time stamps = running sum of frame times per swap chain. Reason: works for every PresentMon version without guessing the time column's unit.
- Stats use the dominant swap chain only; the others are deleted on stop. Reason: overlays (Steam, Discord) present on their own swap chain inside the game.
- Sessions with zero frames are deleted on stop. Reason: a wrong process name would otherwise leave empty rows.
- The sessions list refetches when the recorder state or session id changes (read inside the `httpResource` request). Reason: also covers the game exiting on its own.
- Session detail: `window` uses a value-based `equal`, frame data a separate `computed`. Reason: saving the tag replaces the session object; without this it refetched the hardware history and rebuilt the frame chart (caught by a test).
- `appFieldErrors` directive. Reason: Material 22.3 `MatInput` never refreshes its error state for Signal Forms (its `ngDoCheck` only handles classic forms), so `<mat-error>` and `aria-invalid` stayed off. Remove when Material fixes it.
- Signal Forms used here already (start form, tag/notes), not first in Phase 5. Reason: these are real validated forms.
- Refresh-rate line fixed at 165 Hz for now. Reason: becomes a setting in Phase 5.
- Initial bundle grew 534 → 578 kB raw (still under the 700 kB warning). `MatNavList` pulls `@angular/forms` (40 kB) into the shell. Accepted; replacing the nav list with plain links would win it back if needed.

### Open issues

- Real PresentMon capture untested; the access-denied text match (`access denied|elevat|administrator|performance log users`) is a guess from the docs. Replace `fixtures/presentmon-sample*.synthetic.csv` with a real capture and try one recording.
- The detail page of a session that is still recording does not update live (reload shows new frames).
- Very long sessions (hours at 300 FPS) send millions of frames to the detail page; fine for minutes, would need server-side downsampling for hours.

## Phase 5: Compare and Settings

### Plan

- `shared`: `Settings` type (`pinnedTiles` order, `thresholds` per KPI, `pollMs`, `retentionDays`, `refreshHz`) + limits used by both the agent schema and the web form.
- `agent`: `settings` table (one JSON row), `SettingsStore` (stored values over defaults from env config), `GET/PUT /api/settings` (JSON-schema validated). PUT applies the poll interval to the poller and the retention to the next maintenance run, no restart.
- `web`: `core/settings/SettingsService` (app-wide `httpResource`, falls back to defaults when the agent is down). Live page shows pinned tiles in the saved order with the saved thresholds; session detail uses `refreshHz`.
- `web`: `features/settings/`: Signal Forms on a `linkedSignal` copy of the settings (number limits, warn < crit), tile list with CDK drag and drop + "show" checkboxes, Save / Reset to defaults.
- `web`: `features/compare/` at `/compare?a=&b=`: two session pickers, stats table with deltas (green = better), overlaid frame-time percentile curves, average temps/clocks/power per session from `/api/history`. Links from the Sessions list and session detail.
- Demo: settings saved in `localStorage`; compare works on the demo sessions.
- Optional extras (notifications, PWA): skipped unless time is left; not needed for the core.

### Done

- Shared: `Settings`, `SETTINGS_LIMITS`, `DEFAULT_SETTINGS` (one source for the agent schema, the form limits and the demo).
- Agent: `settings` table + `SettingsStore` (stored values over env defaults; a corrupt row falls back to defaults), `GET/PUT /api/settings` with JSON-schema limits and a warn < crit check. PUT applies the poll interval at once and runs retention maintenance right away.
- Web: `SettingsService` (loads when the stream is up, reloads after reconnect, defaults otherwise). Live page shows pinned tiles in the saved order with saved thresholds. Session detail draws the line at the saved refresh rate.
- Web: Settings page: tile order by drag and drop or ↑/↓ buttons, show/hide checkboxes, thresholds (warn/crit per KPI, crit must be above warn), poll interval, retention, refresh rate; Save / Reset to defaults.
- Web: Compare page `/compare?a=&b=`: two pickers, stats table with B − A and % (green better, red worse, < 0.5 % neutral), frame-time percentile curves (zoomed on the 80–100 tail), average temps/clocks/power per session. Links: "Compare the last two" on Sessions, "Compare with…" on a session.
- Demo: settings saved in `localStorage`; demo history now depends on absolute time, so two sessions get different hardware averages.

### Checks

- `npm run lint` ✅ · `npm run typecheck` ✅ · `npm test` ✅ (shared 39 + 2 skipped, agent 28, web 56) · `npm run build` ✅ (initial 136 kB gzip; Settings chunk 21 kB gzip, Compare 3 kB)
- Manual (browser, real agent): saving a 2000 ms poll interval reaches the agent's `GET /api/settings`.
- Manual (browser, demo): reorder by arrows and drag, hide a tile, save → Live follows; crit ≤ warn shows "Must be above warn." and blocks Save; reload keeps settings; Compare the last two shows deltas, curves and averages.

### Decisions

- Thresholds per KPI tile, not per raw sensor. Reason: tiles are what gets colored; ~150 raw sensors would make an unusable form.
- Only values that differ from the built-in defaults are stored (`pinnedTiles: null` = default set and order). Reason: later changes to defaults still reach users who never touched them.
- Settings load is keyed on the stream being up (request `undefined` while down). Reason: reloads after the agent restarts without an `effect`.
- Settings form edits a `linkedSignal` copy. Reason: nothing changes until Save, and the copy resets to the saved values after Save.
- `@for` over Signal Forms arrays tracks the field object, not a value read from it. Reason: after Save the model is replaced and reading an orphaned field throws NG01904 (found in the browser).
- ↑/↓ buttons next to drag handles. Reason: CDK drag and drop has no keyboard support.
- Compare averages use the mean of equal-width history buckets for each session window. Reason: exact enough for "did the undervolt lower the temperature"; no new agent route.
- Compare is in the side nav (PLAN lists Live, History, Sessions, Settings). Reason: it is a page of its own and was otherwise only reachable from Sessions.
- Optional extras (threshold notifications, PWA) skipped. Reason: PLAN marks them optional; Phase 6 (demo deploy, README) matters more for the portfolio.

### Open issues

- Unsaved edits on the Settings page are replaced if the settings reload (agent reconnects) while editing.

## Phase 6: Portfolio polish

### Plan

- Demo build: `ng build -c demo` forces demo mode (file replacement of a build flag), so the deployed site needs no `?demo=1`. Relative fixture URLs already work under a sub-path.
- GitHub Pages: `.github/workflows/pages.yml` builds the demo with `--base-href /<repo>/`, copies `index.html` to `404.html` (deep links), deploys with the official Pages actions. Manual trigger (`workflow_dispatch`) because Pages must first be enabled in the repo settings, which only the owner should do.
- Playwright (PLAN's tech stack: 1–2 e2e): `web/e2e/` against the dev server in demo mode: Live renders tiles and charts; Sessions → detail → Compare. CI job installs Chromium and runs them.
- Screenshots: a Playwright spec (run on demand) writes `docs/screenshots/*.png` for the README.
- README: what it is, live demo link, screenshots, architecture (Mermaid), run locally (LHM, PresentMon, rights), demo mode, FPS method, project layout, scripts, limitations.

### Done

- `npm run build:demo -w web` (`-c production,demo`): `build-flags.ts` is replaced by `build-flags.demo.ts`, so demo mode is always on. `npm run dev:demo` uses the same configuration (no `?demo=1` needed).
- `.github/workflows/pages.yml`: builds the demo with the repo name as base href, adds `404.html` for deep links, deploys to Pages (manual trigger).
- Playwright: `web/e2e/demo.spec.ts` (Live tiles + charts; Sessions → detail → Compare), new `e2e` CI job. `npm run screenshots -w web` regenerates `docs/screenshots/`.
- README: features, screenshots, Mermaid architecture, Windows setup (LHM, PresentMon, Performance Log Users), agent env vars, FPS method, demo deploy, layout, scripts, limitations.

### Checks

- `npm run lint` ✅ · `npm run typecheck` ✅ (now includes `web/e2e`) · `npm test` ✅ (shared 39 + 2 skipped, agent 28, web 56) · `npm run build` ✅ (initial 136 kB gzip) · `npm run e2e -w web` ✅ (2 passed)
- Manual: demo build served under `/Angular-pc-performance-dashboard/` (like Pages): demo forced on, fixtures load, navigation works.
- Not run: the Pages workflow itself (Pages is not enabled on the repo yet).

### Decisions

- Pages workflow is manual (`workflow_dispatch`). Reason: enabling Pages is a repo setting for the owner; an automatic deploy on every push would fail until then.
- Demo forced by a file replacement, not a runtime flag. Reason: standard Angular build configuration; no `?demo=1` in the shared link.
- Playwright uses the installed Chrome (`channel: "chrome"`). Reason: no 150 MB browser download locally; GitHub's Ubuntu runners ship Chrome.
- e2e runs against the dev server in demo mode. Reason: covers routing, lazy chunks and the demo API without an agent; no extra static server dependency.
- Screenshots are a separate Playwright project, run on demand. Reason: reproducible README images without slowing CI.

### Open issues

- To publish the demo: enable Pages (Settings → Pages → Source: GitHub Actions) and run **Deploy demo**.
- ngx-echarts logs "There is a chart instance already initialized on the dom" once per chart on the Live page (lazy ECharts + first options change race inside ngx-echarts). Harmless; the chart keeps one instance.
- `docs/screenshots` come from the synthetic fixtures; regenerate after adding real captures.
