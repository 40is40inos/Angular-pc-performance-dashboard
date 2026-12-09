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
