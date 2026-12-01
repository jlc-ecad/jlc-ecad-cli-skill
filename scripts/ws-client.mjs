// 向已启动的中继发送命令并等待 ack + result
// 用法：
//   node ws-client.mjs '{"command":"create-project","args":[...]}' [--window <id>] [--port 15269] [--ack-timeout 5000] [--result-timeout 30000]
//   node ws-client.mjs --cli "exec create-project {\"name\":\"x\"}" [--window <id>]
//   node ws-client.mjs list
//   node ws-client.mjs ping

import { WebSocket } from 'ws';
import {
  ACK_TIMEOUT_MS,
  DEFAULT_PORT,
  RESULT_TIMEOUT_MS,
  makeId,
  wsUrl,
} from './protocol.mjs';

function parseArgs(argv) {
  const args = argv.slice(2);
  const opts = {
    action: 'command',
    command: null,
    args: [],
    cli: null,
    window: null,
    port: DEFAULT_PORT,
    ackTimeout: ACK_TIMEOUT_MS,
    resultTimeout: RESULT_TIMEOUT_MS,
  };
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === 'list') opts.action = 'list';
    else if (a === 'ping') opts.action = 'ping';
    else if (a === '--cli') opts.cli = args[i + 1];
    else if (a === '--window') opts.window = args[i + 1];
    else if (a === '--port') opts.port = Number(args[i + 1]);
    else if (a === '--ack-timeout') opts.ackTimeout = Number(args[i + 1]);
    else if (a === '--result-timeout') opts.resultTimeout = Number(args[i + 1]);
    else positional.push(a);
  }

  if (opts.action === 'command') {
    if (opts.cli != null) {
      opts.command = '__cli__';
      opts.args = [opts.cli];
    } else if (positional.length > 0) {
      try {
        const parsed = JSON.parse(positional[0]);
        opts.command = parsed.command;
        opts.args = parsed.args ?? [];
      } catch {
        console.error('❌ 命令参数需为 JSON，如 {"command":"create-project","args":[...]}');
        process.exit(1);
      }
    } else {
      console.error('❌ 缺少命令。用法：ws-client.mjs <json> | --cli "line" | list | ping');
      process.exit(1);
    }
  }

  return opts;
}

function connect(port) {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl(port));
    const timer = setTimeout(() => {
      ws.terminate();
      console.error(
        `❌ ECAD WS bridge 未运行于 ${wsUrl(port)}。请先启动：node .claude/skills/jlc-ecad-cli-skill/scripts/ws-server.mjs start`,
      );
      process.exit(1);
    }, 3000);

    ws.on('open', () => {
      clearTimeout(timer);
      resolve(ws);
    });

    ws.on('error', () => {
      // 连接失败，交给超时或 close 处理
    });
  });
}

function waitFor(ws, predicate, timeoutMs) {
  return new Promise((resolve, reject) => {
    function cleanup() {
      clearTimeout(timer);
      ws.off('message', onMessage);
      ws.off('close', onClose);
      ws.off('error', onClose);
    }

    const onMessage = (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (predicate(msg)) {
        cleanup();
        resolve(msg);
      }
    };

    const onClose = () => {
      cleanup();
      reject(new Error('connection closed'));
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    ws.on('message', onMessage);
    ws.on('close', onClose);
    ws.on('error', onClose);
  });
}

async function main() {
  const opts = parseArgs(process.argv);
  const clientId = makeId();
  const ws = await connect(opts.port);
  ws.send(JSON.stringify({ type: 'hello', role: 'client', clientId }));

  if (opts.action === 'ping') {
    ws.send(JSON.stringify({ type: 'ping' }));
    try {
      await waitFor(ws, (m) => m.type === 'pong', 3000);
      console.log('✅ pong');
      ws.close();
      process.exit(0);
    } catch (err) {
      console.error(`❌ ping 失败：${err.message}`);
      ws.close();
      process.exit(1);
    }
  }

  if (opts.action === 'list') {
    const id = makeId();
    ws.send(JSON.stringify({ type: 'list-windows', id, clientId }));
    try {
      const reply = await waitFor(ws, (m) => m.type === 'windows' && m.id === id, 5000);
      console.log(JSON.stringify(reply.windows, null, 2));
      ws.close();
      process.exit(0);
    } catch (err) {
      console.error(`❌ 获取窗口列表失败：${err.message}`);
      ws.close();
      process.exit(1);
    }
  }

  const id = makeId();
  const commandMsg = {
    type: 'command',
    id,
    clientId,
    command: opts.command,
    args: opts.args,
  };
  if (opts.window) commandMsg.windowId = opts.window;
  ws.send(JSON.stringify(commandMsg));

  let first;
  try {
    first = await waitFor(
      ws,
      (m) => (m.type === 'ack' || m.type === 'error') && m.id === id,
      opts.ackTimeout,
    );
  } catch (err) {
    console.error(
      `❌ 未在 ${opts.ackTimeout}ms 内收到前端确认（ack），连接已断开。原因：${err.message}`,
    );
    ws.close();
    process.exit(1);
  }

  if (first.type === 'error') {
    console.error(`❌ ${first.code}: ${first.message}`);
    ws.close();
    process.exit(1);
  }

  let result;
  try {
    result = await waitFor(ws, (m) => m.type === 'result' && m.id === id, opts.resultTimeout);
  } catch (err) {
    console.error(
      `❌ 未在 ${opts.resultTimeout}ms 内收到执行结果。原因：${err.message}`,
    );
    ws.close();
    process.exit(1);
  }

  if (result.ok) {
    console.log(JSON.stringify(result.result));
    ws.close();
    process.exit(0);
  }

  console.error(`❌ 执行失败：${result.error}`);
  ws.close();
  process.exit(1);
}

main();
