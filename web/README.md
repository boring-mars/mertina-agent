# Mertina Web UI

The browser UI for the Mertina Gateway: React 19, TypeScript, Vite, Tailwind CSS v4 and shadcn/ui.
The Gateway serves the built files from `web/dist` on its own address, so the UI and the API share
one origin. The development plan is [docs/plans/v0.3-web-ui.md](../docs/plans/v0.3-web-ui.md); the
coding and testing rules are in [docs/en/development/](../docs/en/development/coding-style.md#front-end-web).

It covers the whole v0.3 plan: the API client, event-stream reader and run reducer (CP2); the app
shell and session management (CP3); the conversation with streaming, tool cards, stop, a queued
message, drafts, reattaching after a reload and the inspector (CP4); and the error and recovery
states (CP5): retry countdown, model failures with resend, unsent messages, checking an
unconfirmed save against the commit receipt, and resynchronizing after the event buffer overflows.

To build the UI and start the gateway in one go, run `npm --prefix web run serve` from the
repository root.

## Setup

Node.js 22 (see `.nvmrc`) and npm. From the repository root:

```bash
npm --prefix web ci
```

## Develop

Start a Gateway, then the Vite dev server, which proxies `/api` and `/v1` to it:

```bash
uv run mertina gateway
```

```bash
npm --prefix web run dev
```

Open the address Vite prints. The proxy targets `http://127.0.0.1:8765`; set
`MERTINA_WEB_GATEWAY_URL` to use another Gateway. It rewrites both `Host` and `Origin`, because the
Gateway refuses requests whose origin is not its own.

To work without a model key, run the deterministic stub model from `dev/e2e/` instead; its markers
(`[tool]`, `[parallel]`, `[toolerror]`, `[retry]`, `[fail]`, `[slow]`, `[tokens]`) reproduce each
run state. See `dev/e2e/stub_model.py`.

## Build

```bash
npm --prefix web run build
```

The Gateway serves `web/dist` the next time it starts. The build inlines nothing (no inline scripts,
no `data:` fonts), because the Gateway's Content-Security-Policy allows same-origin files only.

## Check

| Command                             | What it does                 |
| ----------------------------------- | ---------------------------- |
| `npm --prefix web run typecheck`    | TypeScript, strict           |
| `npm --prefix web run lint`         | ESLint                       |
| `npm --prefix web run format:check` | Prettier (`format` rewrites) |
| `npm --prefix web test`             | Vitest                       |
| `npm --prefix web run test:e2e`     | Playwright smoke tests       |

## Layout

| Path                    | Contents                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| `src/api/`              | REST client, runtime decoders for every Gateway response, error types, SSE reader                              |
| `src/runs/`             | Typed run events, the pure reducer, the controller that follows a run, and the manager and store for live runs |
| `src/ui/`               | shadcn/ui components and helpers; design tokens are in `src/index.css`                                         |
| `src/app/`              | The app shell, routing, theme, toasts, and `copy.ts`, which holds all UI text                                  |
| `src/chat/`             | Conversation view, Markdown and code highlighting, tool cards, progress strip and composer                     |
| `src/inspector/`        | Run details panel: state, timeline, tool calls and the raw event stream                                        |
| `src/sessions/`         | Session list, rename, delete with undo, command palette, and the queries that poll the Gateway                 |
| `tests/`                | Vitest tests mirroring `src/`; `tests/fixtures/runs/` holds recorded event sequences                           |
| `scripts/recordRun.mjs` | Records a run from a live Gateway as a fixture                                                                 |

## End-to-end smoke tests

`npm --prefix web run test:e2e` builds the UI, then `e2e/serve.mjs` starts the `dev/e2e` stub model
and a Gateway on SQLite (ports 18190 and 18766, data in `web/.e2e-gateway/`), and Playwright drives
Chromium through sending a message, stopping a run, reattaching after a reload and a model failure.
It needs uv and the Python environment (`uv sync --locked`), and once
`npx --prefix web playwright install chromium`.

## Recording run fixtures

Fixtures are recorded from the stub model, never from a real provider, because they are committed.
Start the stub model and `dev/e2e/serve_gateway.py` with an env file that points the Gateway at it,
then, for example:

```bash
node web/scripts/recordRun.mjs --gateway http://127.0.0.1:18765 --name tool --message "look it up [tool]"
```

Run and session IDs are replaced with fixed placeholders. The reducer tests replay every fixture and
compare the result with the Gateway's own final snapshot.
