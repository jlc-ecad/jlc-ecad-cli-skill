# JLC ECAD CLI Skill

[English](README.md) | **简体中文**

一个 Claude Code skill，通过本地 WebSocket 中继驱动浏览器中运行的 ECAD 编辑器。

它让 AI harness 向 `ecad-editor` 前端发送编辑器命令（如 `create-project`、`open-project`、`close-project`，或任意编辑器命令），并接收确认与执行结果。

## 特性

- 在 AI harness 与浏览器窗口之间提供本地 WebSocket 中继。
- 通过 `windowId` 进行多窗口路由。
- 通过 `clientId` 实现多 harness 隔离。
- 带可配置超时的 ack / result 流程。
- 支持结构化 JSON 命令或原始 CLI 文本透传。

## 架构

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

- **Client**（`ws-client.mjs`）：携带唯一 `id` 与 `clientId`，向 Bridge Server 发送命令。
- **Bridge Server**（本地中继，`ws-server.mjs`）：维护前端与客户端连接，按 `windowId` 将命令转发到目标窗口，再按 `clientId` 把回复路由回发起方。
- **Frontend**（`ecad-editor` 中的浏览器插件）：收到命令后立即返回 `ack`，执行完成后返回 `result`。
- Bridge Server 只是本地进程，本身不执行命令；所有编辑器操作都发生在浏览器中。

命令流向：`client → bridge server → frontend`，随后 `frontend → bridge server (ack/result) → client`。

## 前置要求

- Node.js >= 24
- npm（本项目使用 npm，不依赖 pnpm 或 yarn）
- 浏览器中已打开 ECAD 编辑器页面，且前端插件已连接到中继

## 安装

```bash
npm install
```

`ws` 是唯一的运行时依赖。

## 使用

### 1. 启动中继（幂等）

```bash
npm run server
# 或：node scripts/ws-server.mjs start
```

若中继已在运行，会打印 `✅ ... already running ...` 并复用现有实例；若端口被其他进程占用，会打印友好的错误信息。

### 2. 查看已连接的编辑器窗口

```bash
npm run client -- list
# 或：node scripts/ws-client.mjs list
```

输出中包含窗口 id，用于 `--window` 参数。

### 3. 发送命令（结构化 JSON）

```bash
node scripts/ws-client.mjs '{"command":"create-project","args":[{"name":"demo"}]}' --window <windowId>
```

命令 id 复用编辑器 `COMMAND` 体系（如 `create-project` / `open-project` / `close-project`）。

### 4. 发送命令（CLI 文本透传）

```bash
node scripts/ws-client.mjs --cli "exec create-project {\"name\":\"demo\"}" --window <windowId>
```

### 其他选项

- `ping` —— 检查中继连接。
- `--port <port>` —— 覆盖默认端口。
- `--ack-timeout <ms>` —— 确认超时，默认 `5000`。
- `--result-timeout <ms>` —— 结果超时，默认 `30000`。

## 协议要点

- 中继监听 `ws://127.0.0.1:15269`，端口占用时依次尝试后 10 个端口（`15269`–`15279`）。
- 前端以 `role=frontend` + `windowId` 连接；harness 客户端以 `role=client` + `clientId` 连接。
- 每条命令带唯一 `id` + `clientId`。前端先回 `ack`（默认 5 秒超时），执行完回 `result`（默认 30 秒超时）。
- 多窗口时，命令必须显式指定 `--window <windowId>`；否则中继返回 `AMBIGUOUS_WINDOW`。
- 多 harness 靠 `clientId` 隔离，互不串扰。

## 常见错误

| 错误 | 原因 | 解决办法 |
| --- | --- | --- |
| `... 未运行于 ws://127.0.0.1:PORT` | 中继未启动 | 执行第 1 步 |
| `NO_WINDOW` | 没有已连接的编辑器页面 | 打开编辑器页面 / 检查前端插件 |
| `AMBIGUOUS_WINDOW` | 连接了多个窗口 | 运行 `list` 后指定 `--window` |
| `未在 5000ms 内收到前端确认` | 前端未确认 | 检查编辑器页面是否已打开 |

## 项目结构

```text
.
├── SKILL.md              # Skill 定义与说明
├── package.json
├── scripts/
│   ├── protocol.mjs      # 共享常量与工具
│   ├── ws-server.mjs     # 本地 WebSocket 中继
│   └── ws-client.mjs     # CLI 客户端
├── README.md             # 英文 README（默认）
└── README.zh-CN.md       # 中文 README
```
