import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { ServerMsg } from '@pokermate/protocol';
import { startServer, type RunningServer } from '../src/server';

let server: RunningServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

function open(
  port: number,
): Promise<{ ws: WebSocket; msgs: ServerMsg[]; next: () => Promise<ServerMsg> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const msgs: ServerMsg[] = [];
    const waiters: ((m: ServerMsg) => void)[] = [];
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString()) as ServerMsg;
      const w = waiters.shift();
      if (w) w(m);
      else msgs.push(m);
    });
    const next = () =>
      new Promise<ServerMsg>((r) => {
        const m = msgs.shift();
        if (m) r(m);
        else waiters.push(r);
      });
    ws.on('open', () => resolve({ ws, msgs, next }));
    ws.on('error', reject);
  });
}

describe('room server over the network', () => {
  it('the health check answers and shows no room data', async () => {
    server = await startServer();
    const res = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect((await fetch(`http://127.0.0.1:${server.port}/rooms`)).status).toBe(404);
  });

  it('creates a room over a WebSocket, refuses bad and oversized messages, and closes a flood', async () => {
    server = await startServer({ maxMessagesPerSecond: 20 });
    const c = await open(server.port);
    c.ws.send(JSON.stringify({ t: 'create', key: 'k'.repeat(40), nickname: 'Host', settings: {} }));
    expect(await c.next()).toMatchObject({ t: 'joined' });
    expect(await c.next()).toEqual({ t: 'chatLog', messages: [] });
    expect(await c.next()).toMatchObject({ t: 'room', room: { status: 'waiting' } });
    c.ws.send('nonsense');
    expect(await c.next()).toEqual({ t: 'error', code: 'badMessage' });
    const closed = new Promise<number>((r) => c.ws.on('close', (code) => r(code)));
    c.ws.send('x'.repeat(10_000)); // over the 4 KB limit: the socket is closed
    expect(await closed).toBe(1009);
    const d = await open(server.port);
    const flooded = new Promise<number>((r) => d.ws.on('close', (code) => r(code)));
    for (let i = 0; i < 30; i++) d.ws.send(JSON.stringify({ t: 'history' }));
    expect(await flooded).toBe(1008);
  });
});
