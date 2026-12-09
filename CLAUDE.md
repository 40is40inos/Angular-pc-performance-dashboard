# CLAUDE.md: PC Performance Dashboard

## Project

Local PC telemetry dashboard. See `PLAN.md` for architecture, phases and the data model. Follow it; if you need to deviate, say why first.

## Environment

- Windows 11, Git Bash as the terminal. Use bash syntax and forward slashes in scripts.
- Node 24 LTS. npm workspaces: `agent/`, `web/`, `shared/`.
- Hardware: i5-14600KF (P-cores and E-cores, no iGPU), RTX 5070. Don't hardcode it; use it for defaults and examples only.
- Real data samples are in `fixtures/` (`lhm-sample.json`, `presentmon-sample.csv`). Build parsers and tests against them.

## Angular rules (latest version, v22)

- Standalone components only, no NgModules. Zoneless; no zone.js.
- Signals for state (`signal`, `computed`, `linkedSignal`, `effect` only for side effects). Use RxJS only at boundaries (SSE, HTTP streams), converted with `toSignal`.
- `input()`, `output()` and `model()`, not decorators. `inject()`, not constructor injection.
- Built-in control flow (`@if`, `@for` with `track`, `@defer`). No `*ngIf`/`*ngFor`.
- `ChangeDetectionStrategy.OnPush` on every component. Lazy-load feature routes.
- Feature folders: `web/src/app/features/{live,history,sessions,compare,settings}`, `web/src/app/core` (services, models), `web/src/app/shared` (UI pieces).
- Check the installed Angular version and the official docs (angular.dev) before using an API you aren't sure about. Don't use patterns from older versions.

## Agent rules

- Fastify + TypeScript strict mode. Bind to `127.0.0.1:8090` only.
- API types live in `shared/` and are imported by both agent and web. No duplicated interfaces.
- Never crash on LHM or PresentMon failures: log, report status, retry with backoff.

## Workflow

- Work one phase at a time. Before coding a phase, give a short plan (files, steps) and wait for my OK.
- Small commits with clear messages, one per logical step.
- Before saying a phase is done, run from the root: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Report what passed, what failed and what wasn't run.
- I'm learning Angular. At the end of each phase, explain the Angular concepts you used and why, in 5–10 bullets, and point to the files where each one appears.

## Style

- Answers: concise, bullet points, brief but complete explanation of steps.
- Code: Prettier defaults, ESLint clean, no `any` without a comment explaining it.
