import { create } from 'zustand';
import type { Action, HandHistory } from '@pokermate/shared';
import type { PlayerView } from '@pokermate/engine';
import { CHAT_KEEP, cleanChat } from '@pokermate/protocol';
import type {
  ChatMessage,
  ClientMsg,
  ErrorCode,
  HostCommand,
  JoinRequestInfo,
  ResultLine,
  RoomInfo,
  RoomPlayerInfo,
  RoomSettings,
  ServerMsg,
} from '@pokermate/protocol';
import { saveRoomHand } from './history';
import { activeRoom, addHostedRoom, forgetHostedRoom, roomKey, setActiveRoom } from './key';
import { browserSocket, type RoomSocket, type SocketFactory } from './socket';

export type RoomPhase =
  'idle' | 'connecting' | 'waiting' | 'in' | 'declined' | 'removed' | 'closed' | 'ended';

export interface RoomState {
  phase: RoomPhase;
  connected: boolean;
  code: string | null;
  playerId: string | null;
  room: RoomInfo | null;
  players: RoomPlayerInfo[];
  requests: JoinRequestInfo[];
  handId: string | null;
  view: PlayerView | null;
  timer: { seat: number; deadline: number; chips: number } | null;
  /** All-in players are choosing how many times to run it: picks so far, by seat. */
  runs: { deadline: number; picks: Record<number, number> } | null;
  summary: ResultLine[] | null;
  emoji: { playerId: string; code: string; at: number } | null;
  /** The room's latest chat, oldest first. */
  chat: ChatMessage[];
  /** The newest message this player has had on screen; null until the room's chat arrives. */
  chatSeen: number | null;
  /** The message to show in the sender's speech bubble at the table. */
  said: { playerId: string; text: string; at: number } | null;
  /** What is typed in the chat box. Kept until the server has the message, so nothing is lost. */
  chatDraft: string;
  chatSending: boolean;
  /** A server error, or noServer when the room server could not be reached at all. */
  error: ErrorCode | 'noServer' | null;

  create: (nickname: string, settings: Partial<RoomSettings>, password?: string) => void;
  join: (code: string, nickname: string, password?: string) => void;
  resume: (code: string) => void;
  act: (action: Action) => void;
  host: (
    cmd: HostCommand,
    target?: string,
    blinds?: { smallBlind: number; bigBlind: number },
  ) => void;
  send: (msg: ClientMsg) => void;
  setChatDraft: (text: string) => void;
  sendChat: () => void;
  markChatSeen: () => void;
  /** All-in: how many times I want to run it. */
  pickRuns: (runs: number) => void;
  leave: () => void;
  clearError: () => void;
  reset: () => void;
}

interface Deps {
  socket: SocketFactory;
  now: () => number;
  /** Wait before reconnecting, in ms, by attempt number. */
  retryMs: (attempt: number) => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  saveHand: (h: HandHistory, playerId: string) => Promise<void>;
}

let deps: Deps = {
  socket: browserSocket,
  now: () => Date.now(),
  retryMs: (n) => Math.min(10_000, 1000 * 2 ** n),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  saveHand: saveRoomHand,
};

export function setRoomDeps(next: Partial<Deps>): void {
  deps = { ...deps, ...next };
}

const initial = {
  phase: 'idle' as RoomPhase,
  connected: false,
  code: null,
  playerId: null,
  room: null,
  players: [],
  requests: [],
  handId: null,
  view: null,
  timer: null,
  runs: null,
  summary: null,
  emoji: null,
  chat: [] as ChatMessage[],
  chatSeen: null,
  said: null,
  chatDraft: '',
  chatSending: false,
  error: null,
};

/** The private room this browser is in: one WebSocket, reconnecting on its own. */
export const useRoom = create<RoomState>()((set, get) => {
  let socket: RoomSocket | null = null;
  let hello: ClientMsg | null = null;
  let attempts = 0;
  let wanted = false;

  function connect(first: ClientMsg): void {
    socket?.close();
    hello = first;
    wanted = true;
    // A reconnect keeps the table (or the waiting note) on screen; a first connect shows "Connecting".
    const { phase } = get();
    set({ phase: phase === 'in' || phase === 'waiting' ? phase : 'connecting', error: null });
    const s = deps.socket({
      onOpen: () => {
        attempts = 0;
        set({ connected: true });
        s.send(hello!);
      },
      onMessage: (msg) => receive(msg),
      onClose: () => {
        if (socket !== s) return;
        set({ connected: false, chatSending: false });
        socket = null;
        // Never got in: the room server is not reachable. Back to the lobby with a note.
        if (get().phase === 'connecting') {
          wanted = false;
          set({ phase: 'idle', error: 'noServer' });
          return;
        }
        // Dropped while in a room or waiting: come back to the same seat (no new approval).
        const { phase, code } = get();
        if (wanted && code && (phase === 'in' || phase === 'waiting')) {
          deps.setTimeout(() => {
            if (wanted && !socket) connect({ t: 'resume', key: roomKey(), code });
          }, deps.retryMs(attempts++));
        }
      },
    });
    socket = s;
  }

  function receive(msg: ServerMsg): void {
    switch (msg.t) {
      case 'joined':
        set({ phase: 'in', playerId: msg.playerId, code: msg.code, error: null });
        setActiveRoom(msg.code);
        return;
      case 'waiting':
        set({ phase: 'waiting' });
        return;
      case 'declined':
      case 'removed':
      case 'closed':
        wanted = false;
        setActiveRoom(null);
        set({ phase: msg.t, timer: null });
        return;
      case 'room':
        set({ room: msg.room, players: msg.players, requests: msg.requests });
        if (msg.room.status === 'ended') set({ timer: null, runs: null });
        return;
      case 'view':
        set({ view: msg.view, handId: msg.handId });
        if (msg.view.status !== 'betting') set({ timer: null });
        if (msg.view.status !== 'choosing') set({ runs: null });
        return;
      case 'timer':
        set({ timer: { seat: msg.seat, deadline: msg.deadline, chips: msg.chips } });
        return;
      case 'runs':
        set({ runs: { deadline: msg.deadline, picks: msg.picks } });
        return;
      case 'hand': {
        const id = get().playerId;
        if (id) void deps.saveHand(msg.history, id);
        return;
      }
      case 'summary':
        set({ summary: msg.results, phase: 'ended' });
        setActiveRoom(null);
        return;
      case 'emoji':
        set({ emoji: { playerId: msg.playerId, code: msg.code, at: deps.now() } });
        return;
      case 'chat': {
        const { message } = msg;
        const { chat, chatDraft, playerId, error } = get();
        set({
          chat: [...chat, message].slice(-CHAT_KEEP),
          said: { playerId: message.playerId, text: message.text, at: deps.now() },
          ...(message.playerId === playerId && {
            chatSending: false,
            chatDraft: cleanChat(chatDraft) === message.text ? '' : chatDraft,
            error: error === 'chatTooFast' ? null : error,
          }),
        });
        return;
      }
      case 'chatLog':
        // On entering the room the earlier chat counts as read; after a dropped connection, only
        // what this player had already seen does.
        set({ chat: msg.messages, chatSeen: get().chatSeen ?? msg.messages.at(-1)?.id ?? 0 });
        return;
      case 'history':
        for (const h of msg.hands) {
          const id = get().playerId;
          if (id) void deps.saveHand(h, id);
        }
        return;
      case 'error':
        // A wrong code before joining ends the attempt; later errors are shown and play goes on.
        if (get().phase === 'connecting') {
          wanted = false;
          if (msg.code === 'roomClosed' || msg.code === 'unknownKey') setActiveRoom(null);
          const { code } = get();
          if (msg.code === 'roomClosed' && code) forgetHostedRoom(code);
          set({ phase: 'idle' });
        }
        set({ error: msg.code, chatSending: false });
        return;
    }
  }

  return {
    ...initial,
    create(nickname, settings, password) {
      set({ ...initial });
      connect({
        t: 'create',
        key: roomKey(),
        nickname,
        settings,
        ...(password ? { password } : {}),
      });
      const unsub = useRoom.subscribe((s) => {
        if (s.phase === 'in' && s.code) {
          addHostedRoom(s.code, new Date(deps.now()).toISOString());
          unsub();
        } else if (s.phase === 'idle') unsub();
      });
    },
    join(code, nickname, password) {
      set({ ...initial, code: code.toUpperCase() });
      connect({ t: 'join', key: roomKey(), code, nickname, ...(password ? { password } : {}) });
    },
    resume(code) {
      set({ ...initial, code });
      connect({ t: 'resume', key: roomKey(), code });
    },
    act(action) {
      const { handId } = get();
      if (handId) socket?.send({ t: 'act', handId, action });
    },
    pickRuns(runs) {
      const { handId } = get();
      if (handId) socket?.send({ t: 'runs', handId, runs });
    },
    host(cmd, target, blinds) {
      socket?.send({
        t: 'host',
        cmd,
        ...(target ? { target } : {}),
        ...(blinds ? { blinds } : {}),
      });
    },
    send(msg) {
      socket?.send(msg);
    },
    setChatDraft(text) {
      set({ chatDraft: text });
    },
    sendChat() {
      const { chatDraft, chatSending, connected } = get();
      const text = cleanChat(chatDraft);
      if (!text || chatSending || !connected) return;
      set({ chatSending: true });
      socket?.send({ t: 'chat', text });
    },
    markChatSeen() {
      const last = get().chat.at(-1)?.id;
      if (last !== undefined && last !== get().chatSeen) set({ chatSeen: last });
    },
    leave() {
      wanted = false;
      socket?.send({ t: 'leave' });
      socket?.close();
      socket = null;
      setActiveRoom(null);
      set({ ...initial });
    },
    clearError() {
      set({ error: null });
    },
    reset() {
      wanted = false;
      socket?.close();
      socket = null;
      set({ ...initial });
    },
  };
});

/** Go back to the room this browser was in, after a reload. */
export function resumeActiveRoom(): boolean {
  const code = activeRoom();
  if (!code || useRoom.getState().phase !== 'idle') return false;
  useRoom.getState().resume(code);
  return true;
}
