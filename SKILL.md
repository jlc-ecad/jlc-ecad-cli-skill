---
name: jlc-ecad-cli
description: Drives the ECAD editor in a browser over a local WebSocket bridge (create/open/close projects, etc.). Use when an AI needs to control the ECAD frontend editor and execute commands.
---

# JLC ECAD CLI Skill

Drives commands in the `ecad-editor` frontend running in a browser through a local WebSocket bridge server.

## When to use

Use this skill when an AI needs to drive the ECAD editor frontend to execute commands — for example `create-project`, `open-project`, `close-project`, or any other editor command.

## Prerequisites

- Dependencies installed at the repository root (`npm install`; requires the `ws` package).
- The ECAD editor page open in a browser (the frontend plugin scans for the port and connects to the bridge server automatically).

## Steps

### 1. Start the bridge server (idempotent)

```bash
node .claude/skills/jlc-ecad-cli-skill/scripts/ws-server.mjs start
```

- If it is already running, it prints `✅ ... already running ...`; reuse that instance.
- If the port is occupied by a process that is not this service, it prints a friendly error.

### 2. List connected editor windows

```bash
node .claude/skills/jlc-ecad-cli-skill/scripts/ws-client.mjs list
```

Returns a list of window ids to target with `--window`.

### 3. Send a command (structured JSON)

```bash
node .claude/skills/jlc-ecad-cli-skill/scripts/ws-client.mjs '{"command":"create-project","args":[{"name":"demo"}]}' --window <windowId>
```

Command ids follow the editor's `COMMAND` system (e.g. `create-project` / `open-project` / `close-project`).

### 4. Send a command (raw CLI text)

```bash
node .claude/skills/jlc-ecad-cli-skill/scripts/ws-client.mjs --cli "exec create-project {\"name\":\"demo\"}" --window <windowId>
```

## Protocol notes

- Every command carries a unique `id` and a `clientId`. The frontend replies with `ack` first (default 5 s timeout), then `result` after execution (default 30 s timeout).
- Multiple windows: the command must explicitly target one with `--window <windowId>`; if omitted while multiple windows are connected, the relay returns `AMBIGUOUS_WINDOW`.
- Multiple harnesses: isolated by `clientId`, so they do not interfere with each other.

## Common errors

- `❌ ... 未运行于 ws://127.0.0.1:PORT`: the bridge server is not running; run step 1 first.
- `NO_WINDOW`: no editor page is open in the browser, or the frontend plugin is not connected.
- `AMBIGUOUS_WINDOW`: multiple windows are connected; run `list`, then pass `--window`.
- `未在 5000ms 内收到前端确认`: the frontend did not respond; check whether the editor page is open.
