// 本地 WS 中继：前端以 role=frontend 连入、harness 客户端以 role=client 连入
// 中继按 windowId 路由命令、按 clientId 路由 ack/result
// 用法：node ws-server.mjs start [--port 15269]

import { WebSocketServer, WebSocket } from 'ws';
import { DEFAULT_PORT, HOST, PORT_SPAN, wsUrl } from './protocol.mjs';

function parseArgs(argv) {
  const args = argv.slice(2);
  const opts = { port: DEFAULT_PORT };
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--port') opts.port = Number(args[i + 1]);
  }
  return opts;
}

function tryBind(port) {
  return new Promise((resolve) => {
    const wss = new WebSocketServer({ host: HOST, port });
    wss.on('listening', () => resolve({ wss, port }));
    wss.on('error', () => resolve(null));
  });
}

function ping(port) {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl(port));
    const timer = setTimeout(() => {
      ws.terminate();
      resolve(false);
    }, 1000);

    ws.on('open', () => {
      ws.on('message', (data) => {
        let msg;
        try {
          msg = JSON.parse(data.toString());
        } catch {
          return;
        }
        if (msg.type === 'pong') {
          clearTimeout(timer);
          ws.close();
          resolve(true);
        }
      });
      ws.send(JSON.stringify({ type: 'ping' }));
    });

    ws.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

function runServer(wss, port) {
  const frontends = new Map(); // windowId -> socket
  const clients = new Map(); // clientId -> socket

  function send(socket, obj) {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(obj));
    }
  }

  wss.on('connection', (socket) => {
    let role = null;
    let key = null;

    socket.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        send(socket, { type: 'pong' });
        return;
      }

      if (msg.type === 'hello') {
        role = msg.role;
        if (role === 'frontend' && msg.windowId) {
          key = msg.windowId;
          frontends.set(key, socket);
        } else if (role === 'client' && msg.clientId) {
          key = msg.clientId;
          clients.set(key, socket);
        }
        return;
      }

      if (msg.type === 'command') {
        let target;
        if (msg.windowId) {
          target = frontends.get(msg.windowId);
          if (!target) {
            send(socket, {
              type: 'error',
              id: msg.id,
              clientId: msg.clientId,
              code: 'WINDOW_NOT_FOUND',
              message: `No editor window with windowId=${msg.windowId}`,
            });
            return;
          }
        } else {
          const ids = [...frontends.keys()];
          if (ids.length === 0) {
            send(socket, {
              type: 'error',
              id: msg.id,
              clientId: msg.clientId,
              code: 'NO_WINDOW',
              message: 'No editor window connected.',
            });
            return;
          }
          if (ids.length > 1) {
            send(socket, {
              type: 'error',
              id: msg.id,
              clientId: msg.clientId,
              code: 'AMBIGUOUS_WINDOW',
              message: `Multiple windows connected (${ids.join(', ')}); specify --window.`,
            });
            return;
          }
          target = frontends.get(ids[0]);
        }
        send(target, msg);
        return;
      }

      if (msg.type === 'ack' || msg.type === 'result') {
        send(clients.get(msg.clientId), msg);
        return;
      }

      if (msg.type === 'list-windows') {
        const windows = [...frontends.keys()].map((windowId) => ({ windowId }));
        send(socket, { type: 'windows', id: msg.id, clientId: msg.clientId, windows });
      }
    });

    socket.on('close', () => {
      if (role === 'frontend' && key) frontends.delete(key);
      if (role === 'client' && key) clients.delete(key);
    });
  });

  console.log(`✅ ECAD WS bridge started at ${wsUrl(port)}`);
}

async function main() {
  const opts = parseArgs(process.argv);
  const startPort = opts.port;
  const ports = [];
  for (let port = startPort; port < startPort + PORT_SPAN; port += 1) {
    ports.push(port);
  }

  // 已有实例在跑则直接复用，避免重复启动
  for (const port of ports) {
    if (await ping(port)) {
      console.log(`✅ ECAD WS bridge already running at ${wsUrl(port)} — reuse it.`);
      process.exit(0);
    }
  }

  // 没有已有实例，绑定第一个可用端口
  for (const port of ports) {
    const bound = await tryBind(port);
    if (bound) {
      runServer(bound.wss, port);
      return;
    }
  }

  console.error(
    `❌ Ports ${startPort}-${startPort + PORT_SPAN - 1} are busy and no ECAD WS bridge is responding.`,
  );
  process.exit(1);
}

main();
