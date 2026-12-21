import { createServer as createHttpServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_MESSAGE_BYTES, type ServerMsg } from '@pokermate/protocol';
import { realClock, type Clock } from './clock';
import { RoomManager, type ClientConn, type ManagerOptions } from './manager';
import { RoomStore } from './store';

export interface ServerOptions extends Partial<ManagerOptions> {
  port?: number;
  host?: string;
  /** Messages each connection may send per second before it is closed. */
  maxMessagesPerSecond?: number;
  /** Use the X-Forwarded-For address (behind the reverse proxy). */
  trustProxy?: boolean;
}

export interface RunningServer {
  port: number;
  manager: RoomManager;
  store: RoomStore;
  close(): Promise<void>;
}

function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  const fwd = req.headers['x-forwarded-for'];
  if (trustProxy && typeof fwd === 'string') return fwd.split(',')[0]!.trim();
  return req.socket.remoteAddress ?? 'unknown';
}

/** The room server: a health check at /health and the WebSocket at /ws. */
export async function startServer(o: ServerOptions = {}): Promise<RunningServer> {
  const clock: Clock = o.clock ?? realClock;
  const store = o.store ?? new RoomStore();
  const manager = new RoomManager({ ...o, clock, store });
  const http = createHttpServer((req, res) => {
    if (req.url === '/health') {
      // Says the server is up; never shows room data.
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MESSAGE_BYTES });
  const limit = o.maxMessagesPerSecond ?? 20;

  wss.on('connection', (ws: WebSocket, req) => {
    const conn: ClientConn = {
      ip: clientIp(req, o.trustProxy ?? false),
      send: (msg: ServerMsg) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
      close: () => ws.close(),
    };
    let windowStart = clock.now();
    let count = 0;
    ws.on('message', (data, isBinary) => {
      if (clock.now() - windowStart > 1000) {
        windowStart = clock.now();
        count = 0;
      }
      if (++count > limit) return ws.close(1008, 'Too many messages');
      if (isBinary) return conn.send({ t: 'error', code: 'badMessage' });
      manager.receive(conn, data.toString());
    });
    ws.on('close', () => manager.disconnect(conn));
    ws.on('error', () => ws.close());
  });

  const sweep = setInterval(() => manager.sweep(), 60_000);
  await new Promise<void>((resolve) => http.listen(o.port ?? 0, o.host ?? '127.0.0.1', resolve));
  return {
    port: (http.address() as AddressInfo).port,
    manager,
    store,
    close: async () => {
      clearInterval(sweep);
      for (const ws of wss.clients) ws.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => http.close(() => resolve()));
    },
  };
}
