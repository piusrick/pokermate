import type { ClientMsg, ServerMsg } from '@pokermate/protocol';

/** A connection to the room server; swappable in tests. */
export interface RoomSocket {
  send(msg: ClientMsg): void;
  close(): void;
}

export interface SocketHandlers {
  onOpen: () => void;
  onMessage: (msg: ServerMsg) => void;
  onClose: () => void;
}

export type SocketFactory = (handlers: SocketHandlers) => RoomSocket;

/** The room server's WebSocket: the same site at /ws (the reverse proxy passes it on). */
export function roomServerUrl(loc: Pick<Location, 'protocol' | 'host'> = location): string {
  const configured = import.meta.env.VITE_ROOM_SERVER_URL as string | undefined;
  if (configured) return configured;
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/ws`;
}

export const browserSocket: SocketFactory = (h) => {
  const ws = new WebSocket(roomServerUrl());
  ws.onopen = () => h.onOpen();
  ws.onmessage = (e: MessageEvent<string>) => {
    try {
      h.onMessage(JSON.parse(e.data) as ServerMsg);
    } catch {
      // Ignore anything that is not a server message.
    }
  };
  ws.onclose = () => h.onClose();
  return {
    send: (msg) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
    close: () => ws.close(),
  };
};
