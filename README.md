# JLC ECAD CLI Skill

**English** | [简体中文](README.zh-CN.md)

A Claude Code skill that drives the ECAD editor running in a browser over a local WebSocket relay.

It lets an AI harness send editor commands (such as `create-project`, `open-project`, `close-project`, or any editor command) to the `ecad-editor` frontend and receive acknowledgements and results.

## Features

- Local WebSocket relay between the AI harness and browser windows.
- Multi-window routing by `windowId`.
- Multi-harness isolation by `clientId`.
- Ack/result flow with configurable timeouts.
- Structured JSON commands or raw CLI text passthrough.

## Architecture

```mermaid
graph LR
    FE["Browser (ecad-editor)<br/>frontend plugin<br/>role=frontend, windowId"]
    RL["Bridge Server<br/>ws-server.mjs<br/>ws://127.0.0.1:15269"]
    CL["Client<br/>ws-client.mjs<br/>role=client, clientId"]

    CL -- "command { id, clientId }" --> RL
    RL -- "forward by windowId" --> FE
    FE -- "ack / result" --> RL
    RL -- "reply by clientId" --> CL
```

- **Client** (`ws-client.mjs`): sends a command with a unique `id` and a `clientId` to the bridge server.
- **Bridge Server** (relay, `ws-server.mjs`): keeps the frontend and client connections, forwards each command to the target window (`windowId`), and routes replies back to the originating client (`clientId`).
- **Frontend** (browser plugin in `ecad-editor`): receives the command, returns `ack` immediately, then `result` after execution.
- The bridge server is a local-only process and does not execute commands itself; all editor work happens in the browser.

Command flow: `client → bridge server → frontend`, then `frontend → bridge server (ack/result) → client`.

## Requirements

- Node.js >= 24
- npm (this project uses npm; no pnpm or yarn)
- An ECAD editor page open in a browser, with the frontend plugin connected to the relay

## Installation

```bash
npm install
```

`ws` is the only runtime dependency.

## Usage

### 1. Start the relay (idempotent)

```bash
npm run server
# or: node scripts/ws-server.mjs start
```

If the relay is already running, it prints `✅ ... already running ...` and reuses the existing instance. If the ports are occupied by another process, it prints a friendly error.

### 2. List connected editor windows

```bash
npm run client -- list
# or: node scripts/ws-client.mjs list
```

The output contains the window ids to pass to `--window`.

### 3. Send a command (structured JSON)

```bash
node scripts/ws-client.mjs '{"command":"create-project","args":[{"name":"demo"}]}' --window <windowId>
```

Command ids follow the editor `COMMAND` system (e.g. `create-project`, `open-project`, `close-project`).

### 4. Send a command (raw CLI text)

```bash
node scripts/ws-client.mjs --cli "exec create-project {\"name\":\"demo\"}" --window <windowId>
```

### Other options

- `ping` — check the relay connection.
- `--port <port>` — override the default port.
- `--ack-timeout <ms>` — acknowledgement timeout, default `5000`.
- `--result-timeout <ms>` — result timeout, default `30000`.

## Protocol

- The relay listens on `ws://127.0.0.1:15269` and tries the next 10 ports (`15269`–`15279`) when a port is busy.
- The frontend connects with `role=frontend` and a `windowId`; harness clients connect with `role=client` and a `clientId`.
- Every command carries a unique `id` and a `clientId`. The frontend replies with `ack` (default 5 s timeout), then `result` (default 30 s timeout).
- If multiple windows are connected, `--window <windowId>` is required; otherwise the relay returns `AMBIGUOUS_WINDOW`.
- Multiple harnesses are isolated by `clientId`.

## Common errors

| Error | Cause | Fix |
| --- | --- | --- |
| `... 未运行于 ws://127.0.0.1:PORT` | Relay not started | Run step 1 |
| `NO_WINDOW` | No editor page connected | Open the editor page / check the frontend plugin |
| `AMBIGUOUS_WINDOW` | Multiple windows connected | Run `list` and pass `--window` |
| `未在 5000ms 内收到前端确认` | The frontend did not acknowledge | Check that the editor page is open |

## Project structure

```text
.
├── SKILL.md              # Skill definition and instructions
├── package.json
├── scripts/
│   ├── protocol.mjs      # Shared constants and helpers
│   ├── ws-server.mjs     # Local WebSocket relay
│   └── ws-client.mjs     # CLI client
├── README.md             # English README (default)
└── README.zh-CN.md       # Chinese README
```
