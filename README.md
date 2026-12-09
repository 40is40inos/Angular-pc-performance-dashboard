# PC Performance Dashboard

Local telemetry dashboard for a Windows gaming PC: live temperatures, clocks and power from
LibreHardwareMonitor, stored history, and FPS sessions recorded with PresentMon, so you can
compare settings such as stock vs. undervolt.

- **Agent**: Node 24 + Fastify + `node:sqlite`, listens on `127.0.0.1:8090` only.
- **Web**: Angular 22 (standalone, zoneless, signals, Signal Forms, `httpResource`), Angular Material, ECharts.
- **Demo mode**: the web app replays recorded fixtures with no agent: `npm run dev:demo`, or the deployed demo (see [Deploy the demo](#deploy-the-demo)).

![Live page](docs/screenshots/live.png)

| Session detail                                  | Compare                                           |
| ----------------------------------------------- | ------------------------------------------------- |
| ![Session detail](docs/screenshots/session.png) | ![Compare sessions](docs/screenshots/compare.png) |
| **History**                                     | **Settings**                                      |
| ![History](docs/screenshots/history.png)        | ![Settings](docs/screenshots/settings.png)        |

## Features

- **Live**: KPI tiles (CPU package, hottest core, P/E-core clocks, CPU power, Vcore, GPU temp/hotspot/clock/power, fan) colored by threshold, and rolling 5-minute charts. Updates over Server-Sent Events; shows when the agent or LHM is down and reconnects by itself.
- **History**: any stored sensors over 1 h / 6 h / 24 h / 7 d or a custom range, one zoomable chart per unit, CSV export. The URL holds the view.
- **Sessions**: start/stop a PresentMon recording for a game's `.exe`, live FPS while recording, stats per session (avg FPS, 1 % and 0.1 % lows, frame-time percentiles), frame-time chart with the monitor's refresh-rate line, FPS histogram, and temps/clocks/power for the same time window.
- **Compare**: two sessions side by side: stats with deltas, frame-time percentile curves, average hardware readings.
- **Settings**: tile order and visibility (drag and drop), warn/crit thresholds, poll interval, history retention, refresh rate. Stored by the agent.

## Architecture

```mermaid
flowchart LR
  LHM["LibreHardwareMonitor<br/>web server :8085<br/>/data.json"]
  PM["PresentMon console<br/>(ETW, CSV on stdout)"]
  subgraph Agent ["agent (Node, 127.0.0.1:8090)"]
    Poller["LhmPoller<br/>1 s, backoff when down"]
    Recorder["SessionRecorder<br/>spawns PresentMon"]
    DB[("SQLite<br/>samples, 1-min rollups,<br/>sessions, frames, settings")]
    API["REST + SSE<br/>/api/*"]
  end
  subgraph Web ["web (Angular)"]
    Stream["TelemetryService<br/>SSE → reducer → signals"]
    Pages["Live · History · Sessions<br/>Compare · Settings"]
  end
  Shared["shared/<br/>types, LHM + PresentMon parsers,<br/>FPS stats"]

  LHM -- HTTP poll --> Poller
  PM -- stdout --> Recorder
  Poller --> DB
  Recorder --> DB
  Poller --> API
  Recorder --> API
  DB --> API
  API -- "SSE /api/stream" --> Stream
  API -- "HTTP (httpResource)" --> Pages
  Stream --> Pages
  Shared -.-> Agent
  Shared -.-> Web
```

Why an agent between LHM and the browser: LHM returns a nested tree with locale-formatted strings
(`"45,0 °C"`), history needs storage, and FPS needs a spawned process, which a browser can't start.

## Run locally (Windows)

Requirements: Windows 10/11, Node 24 (`.nvmrc`), [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor), and for FPS the [PresentMon](https://github.com/GameTechDev/PresentMon/releases) console exe.

1. Install: `npm install`
2. LibreHardwareMonitor: **Options → Remote Web Server → Run** (port 8085). Check that http://localhost:8085/data.json loads.
3. For FPS sessions: put the PresentMon console exe at `tools/PresentMon.exe` (or set `PRESENTMON_PATH`).
4. PresentMon needs admin rights **or** membership in the **Performance Log Users** group. Either run the agent from an elevated terminal, or add your user once from an elevated terminal and then sign out and back in:
   ```powershell
   net localgroup "Performance Log Users" $env:USERNAME /add
   ```
   Without this, Start shows the error in the UI instead of recording.
5. Start agent + web: `npm run dev`, then open http://localhost:4200.

To try it without hardware: `npm run dev:demo` (fixtures only), or `npm run fake-lhm -w agent` in one terminal and `npm run dev` in another (agent polls a fake LHM that serves the fixture).

### Agent configuration (environment variables)

| Variable          | Default                           | Meaning                                       |
| ----------------- | --------------------------------- | --------------------------------------------- |
| `PORT`            | `8090`                            | Agent port (host is always `127.0.0.1`)       |
| `LHM_URL`         | `http://localhost:8085/data.json` | LibreHardwareMonitor endpoint                 |
| `POLL_MS`         | `1000`                            | Default poll interval (Settings overrides it) |
| `RETENTION_DAYS`  | `7`                               | Default retention (Settings overrides it)     |
| `RAW_HOURS`       | `24`                              | Raw 1 s samples kept before 1-minute rollup   |
| `DB_PATH`         | `agent/data/pcdash.db`            | SQLite file                                   |
| `PRESENTMON_PATH` | `tools/PresentMon.exe`            | PresentMon console exe                        |

## FPS method

PresentMon reports one row per presented frame. Per session:

- Only the **dominant swap chain** (the one with most frames) counts; overlays such as Steam or Discord present on their own swap chain inside the game process.
- Frame time = `MsBetweenPresents` (PresentMon 1.x and current 2.x) or `FrameTime` (early 2.x). Rows with `NA` or ≤ 0 are skipped. Frame timestamps are the running sum of frame times, so no assumption about the time column's unit is needed.
- **Average FPS** = frames / total duration (= 1000 / mean frame time). Not the mean of per-frame FPS, which overweights fast frames.
- **1 % low** = 1000 / 99th-percentile frame time; **0.1 % low** = 1000 / 99.9th-percentile frame time. "The FPS that 99 % of frames beat."
- Percentiles use linear interpolation between closest ranks (the "type 7" method used by NumPy and Excel).

Code: [`shared/src/fps-stats.ts`](shared/src/fps-stats.ts), [`shared/src/presentmon.ts`](shared/src/presentmon.ts).

## Deploy the demo

The demo build forces demo mode, so it needs no agent: `npm run build:demo -w web`.

GitHub Pages (one-time, by the repo owner): **Settings → Pages → Source: GitHub Actions**. Then run
the **Deploy demo** workflow from the Actions tab. The site appears at
`https://<owner>.github.io/<repo>/`.

## Project layout

```
agent/    Fastify agent: LHM poller, SQLite store, PresentMon recorder, REST + SSE
shared/   API types, LHM and PresentMon parsers, FPS statistics (used by agent and web)
web/      Angular app
  src/app/core/      services: telemetry stream, settings, sessions API, demo mode, charts
  src/app/features/  live, history, sessions, compare, settings (lazy routes)
  src/app/shared/ui/ KPI tile, charts, connection badge
  e2e/               Playwright tests and README screenshots
fixtures/ LHM and PresentMon samples (*.synthetic.* until replaced by real captures)
```

## Scripts

| Command                      | What it does                                       |
| ---------------------------- | -------------------------------------------------- |
| `npm run dev`                | Agent (watch) + web dev server                     |
| `npm run dev:demo`           | Web only, demo mode                                |
| `npm run lint`               | ESLint + Prettier check                            |
| `npm run typecheck`          | TypeScript in all workspaces                       |
| `npm test`                   | Vitest: shared, agent, web                         |
| `npm run build`              | Build all workspaces                               |
| `npm run e2e -w web`         | Playwright e2e against the demo (uses your Chrome) |
| `npm run screenshots -w web` | Regenerate `docs/screenshots/`                     |
| `npm run fake-lhm -w agent`  | Serve the LHM fixture on :8085                     |

## Limitations

- Windows only for real data (LHM and PresentMon are Windows tools); demo mode runs anywhere.
- The fixtures in `fixtures/` are synthetic until replaced with real captures (`*.synthetic.*`).
- A session's detail page does not update live while it is still recording.
- Very long sessions (hours at high FPS) send every frame to the detail page; fine for minutes.
- One recording at a time.
