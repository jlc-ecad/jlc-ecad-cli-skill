// 共享协议常量与工具（ws-server.mjs 与 ws-client.mjs 共用）

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 15269;
export const PORT_SPAN = 11;
export const ACK_TIMEOUT_MS = 5000;
export const RESULT_TIMEOUT_MS = 30000;

export function wsUrl(port) {
  return `ws://${HOST}:${port}`;
}

export function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
