# PC Performance Dashboard: Plan

A local dashboard for live and historical temperatures, clocks, power and FPS on a Windows gaming PC.
Goals: learn modern Angular properly, and have a portfolio project with a live demo.

## 1. Architecture

```
LibreHardwareMonitor (web server :8085, /data.json) ─┐
                                                     ├─> agent (Node + TS, 127.0.0.1:8090) ─> SQLite
PresentMon console (ETW, per-frame CSV on stdout) ───┘          │
                                                                ├─ REST  /api/...
                                                                └─ SSE   /api/stream
                                                                          │
                                                       Angular web app (:4200, dev proxy → :8090)
```

Why a separate agent instead of calling LHM straight from Angular:

- LHM returns a nested tree with locale-formatted strings ("45,0 °C" on Greek locale). The agent turns this into clean, typed numbers.
- FPS needs a spawned process (PresentMon), which a browser can't start.
- History needs a store (SQLite).
- The browser talks to one origin through the dev proxy, so there are no CORS issues.

## 2. Tech stack

| Part           | Choice                                                                                     | Reason                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Monorepo       | npm workspaces: `agent/`, `web/`, `shared/`                                                | One `npm install`; shared TS types for the API contract                                                    |
| Agent          | Node 24 LTS, TypeScript, Fastify, `node:sqlite`                                            | Small and fast; built-in SQLite means no native build on Windows (fall back to `better-sqlite3` if needed) |
| Live transport | Server-Sent Events                                                                         | One-way stream, simpler than WebSockets, auto-reconnect                                                    |
| Web            | Latest Angular (v22): standalone, signals, zoneless, `@if/@for`, `httpResource`/`resource` | The skills to learn; no NgModules, no zone.js                                                              |
| UI             | Angular Material + CDK                                                                     | Cards, tables, date pickers, drag-to-reorder tiles                                                         |
| Charts         | ECharts via `ngx-echarts`                                                                  | Handles large time series (thousands of frame-time points), dark theme, zoom                               |
| Tests          | Vitest (agent + web), Playwright (1–2 e2e)                                                 | Vitest is the Angular CLI default                                                                          |
| Quality        | ESLint (angular-eslint), Prettier, GitHub Actions CI                                       | Run on every push                                                                                          |

## 3. Data model

- **SensorReading** `{ id, hardware, name, type: 'temperature'|'clock'|'load'|'power'|'voltage'|'fan'|'data', unit, value, min, max, ts }`. `id` is LHM's `SensorId` (e.g. `/intelcpu/0/temperature/0`) when present, otherwise a path built from the tree.
- **samples** table: `(ts, sensor_id, value)`, written every 1 s. Downsample to 1-minute averages after 24 h; delete raw rows after 7 days (configurable).
- **fps_sessions** table: `(id, process, started_at, ended_at, avg_fps, p1_low, p01_low, frametime_p50, p95, p99, notes, tag)`.
- **frames** table: `(session_id, t_ms, frametime_ms)`, or one compressed blob per session.
- FPS stats: average FPS = frames / duration. 1% low and 0.1% low = FPS at the 99th and 99.9th percentile frame time. Document the method in the README.

## 4. Phases (each one ends with working software)

### Phase 0: Prerequisites (manual, ~15 min)

1. LHM: Options → Remote Web Server → Run (port 8085). Check that `http://localhost:8085/data.json` loads.
2. Save a real snapshot as a test fixture: `curl -s http://localhost:8085/data.json > fixtures/lhm-sample.json`
3. Download the PresentMon console exe (GitHub releases, GameTechDev/PresentMon) to `tools/`.
4. PresentMon needs admin rights or membership in the **Performance Log Users** group (then sign out and back in). Record ~30 s of CS2 to `fixtures/presentmon-sample.csv`.
   - PresentMon uses ETW, not injection, so it's safe with VAC.

### Phase 1: Agent, live sensors

- Poll `/data.json` every 1 s, flatten the tree, parse values for any locale, map them to `SensorReading`.
- `GET /api/health`, `GET /api/sensors` (current snapshot), `GET /api/stream` (SSE, one event per poll).
- Mark the agent `stale` when LHM is unreachable and back off; never crash.
- Unit tests: the parser against `fixtures/lhm-sample.json`, including comma decimals and missing values.

### Phase 2: Web MVP, live view

- Layout: toolbar, side nav (Live, History, Sessions, Settings).
- **Live page**: KPI tiles (CPU package temp, hottest core, P-core and E-core clock, package power, Vcore, GPU temp, hotspot, GPU clock, GPU power, fan RPM), colored by threshold, plus 3 rolling 5-minute charts (temps, clocks, power).
- A `TelemetryService` wraps SSE into signals: `readings = signal<Map<id, SensorReading>>`, `history = signal<ring buffer>`, `connection = signal<'live'|'stale'|'down'>`.
- Learn here: signals, `computed`, `effect`, `input()/output()`, control flow, `inject()`, `DestroyRef` cleanup.

### Phase 3: Persistence and History

- The agent writes samples to SQLite with retention and downsampling.
- `GET /api/history?sensors=a,b&from&to&step` returns server-side aggregated rows.
- **History page**: sensor picker, range presets (1 h, 6 h, 24 h, 7 d, custom), zoomable chart, CSV export.
- Learn here: routing with query params as state, `httpResource`, reactive or signal forms, lazy routes.

### Phase 4: FPS sessions

- `POST /api/sessions/start {process:"cs2.exe"}` and `POST /api/sessions/stop`. The agent spawns PresentMon with stdout CSV output, parses it as a stream, and pushes live FPS over SSE.
- Parse CSV columns from the header, supporting both v1 (`MsBetweenPresents`) and v2 (`FrameTime`) formats.
- **Sessions page**: table (date, game, avg, 1% low, 0.1% low, tag), detail view with a frame-time chart (165 Hz reference line), FPS histogram, and temps, clocks and power for the same time window on a shared, synced x-axis.
- Learn here: route params, a child component per chart, sharing state across components, `@defer` for heavy charts.

### Phase 5: Compare and Settings

- **Compare**: pick 2 sessions (e.g. `stock` vs `undervolt -0.075V`) and show a side-by-side stats delta, overlaid frame-time percentile curves, and average temp, clock and power.
- **Settings**: pinned tiles (CDK drag and drop), thresholds per sensor, poll interval, retention. Stored in SQLite through `GET/PUT /api/settings`.
- Optional: browser notification when a threshold is crossed; PWA installable.

### Phase 6: Portfolio polish

- **Demo mode**: the web app replays `fixtures/` with no agent (`?demo=1` or a build config). Deploy it to Vercel or GitHub Pages as the live link.
- README with screenshots or GIF, an architecture diagram, "Run locally" steps, and the FPS method.
- CI: lint, type-check, test and build on every push.

## 5. Definition of done (every phase)

- `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` all pass at the root.
- New logic has tests; nothing is hardcoded to a specific machine (sensor IDs come from config or are auto-detected).
- Short summary: what was built, what was verified, which Angular concepts were used.

## 6. Risks

| Risk                                 | Mitigation                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| LHM JSON changes between versions    | Parse defensively; use the fixture-based tests; prefer `SensorId` when present                        |
| Locale-formatted numbers             | A single `parseLhmValue()` with tests for `,` and `.`                                                 |
| PresentMon needs elevation           | Detect access-denied errors, show a clear message in the UI, document the Performance Log Users group |
| Chart performance with long sessions | ECharts `sampling: 'lttb'`, downsample on the server for history                                      |
| Scope creep                          | Ship phases in order; Phase 5 and later are optional                                                  |
