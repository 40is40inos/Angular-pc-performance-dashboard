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
