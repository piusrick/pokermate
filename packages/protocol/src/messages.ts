import type { Action, Chips, HandHistory } from '@pokermate/shared';
import { cleanNickname } from '@pokermate/shared';
import { MAX_RUNS, type PlayerView } from '@pokermate/engine';
import { cleanChat, type ChatMessage } from './chat';
import { isRoomCode, normaliseCode } from './codes';
import { isEmojiCode } from './emoji';
import { MAX_REBUY, type RoomSettings } from './settings';

/** Largest message a browser may send, in bytes. */
export const MAX_MESSAGE_BYTES = 4096;

/** A browser's private player key (random, kept on the device); proves who is reconnecting. */
export const KEY_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;

export type HostCommand =
  | 'start'
  | 'pause'
  | 'resume'
  | 'end'
  | 'remove'
  | 'approveJoin'
  | 'declineJoin'
  | 'approveRebuy'
  | 'setBlinds';

export const HOST_COMMANDS: readonly HostCommand[] = [
  'start',
  'pause',
  'resume',
  'end',
  'remove',
  'approveJoin',
  'declineJoin',
  'approveRebuy',
  'setBlinds',
];

export type ClientMsg =
  | { t: 'create'; key: string; nickname: string; settings: unknown; password?: string }
  | { t: 'join'; key: string; code: string; nickname: string; password?: string }
  | { t: 'resume'; key: string; code: string }
  | { t: 'sit'; seat: number }
  | { t: 'sitOut' }
  | { t: 'back' }
  /**
   * Out of chips: how many starting stacks to buy. With automatic rebuys and chips left, how many
   * to get next time.
   */
  | { t: 'rebuy'; buyIns: number }
  /** Spend one time chip on my turn. */
  | { t: 'timeChip'; handId: string }
  | { t: 'act'; handId: string; action: Action }
  /** All-in with cards to come: how many times I want to run it (1 to 3). */
  | { t: 'runs'; handId: string; runs: number }
  | {
      t: 'host';
      cmd: HostCommand;
      target?: string;
      blinds?: { smallBlind: number; bigBlind: number };
    }
  | { t: 'emoji'; code: string }
  | { t: 'chat'; text: string }
  | { t: 'history' }
  | { t: 'leave' };

export type RoomStatus = 'waiting' | 'running' | 'paused' | 'ended';

/** What every approved player sees about the room. Never the password or anyone's key. */
export interface RoomInfo {
  code: string;
  status: RoomStatus;
  settings: RoomSettings;
  hasPassword: boolean;
  hostPlayerId: string;
  /** Blinds that apply from the next hand, after a change by the host. */
  nextBlinds: { smallBlind: Chips; bigBlind: Chips } | null;
  /** Most starting stacks a rebuy may be now: never more chips than the chip leader, at least one. */
  maxRebuy: number;
}

export interface RoomPlayerInfo {
  playerId: string;
  nickname: string;
  seat: number | null;
  stack: Chips;
  status: 'active' | 'sittingOut' | 'waitingForBigBlind';
  connected: boolean;
  timeChipsLeft: number;
  /** Starting stacks asked for and waiting for the host (0: none). */
  rebuyRequested: number;
  /** Starting stacks to get at the next automatic rebuy. */
  autoRebuy: number;
  /** Starting stacks bought after the first one. */
  rebuys: number;
}

export interface JoinRequestInfo {
  requestId: string;
  nickname: string;
}

export interface ResultLine {
  playerId: string;
  nickname: string;
  /** Result in big blinds (docs/SPEC.md: rooms show results in big blinds only). */
  bb: number;
  rebuys: number;
  /** Play-money chips: starting stack plus rebuys, the stack at the end, and the difference. */
  chipsIn: Chips;
  stack: Chips;
  net: Chips;
}

export type ErrorCode =
  | 'badMessage'
  | 'tooBig'
  | 'badCode'
  | 'roomClosed'
  | 'badPassword'
  | 'rateLimited'
  | 'badNickname'
  | 'badSettings'
  | 'notInRoom'
  | 'notHost'
  | 'seatTaken'
  | 'badSeat'
  | 'notYourTurn'
  | 'oldHand'
  | 'illegalAction'
  | 'rebuyOff'
  | 'rebuyTooBig'
  | 'notNow'
  | 'unknownKey'
  | 'chatTooFast';

export type ServerMsg =
  | { t: 'joined'; playerId: string; code: string }
  | { t: 'waiting' }
  | { t: 'declined' }
  | { t: 'removed' }
  | { t: 'closed' }
  | { t: 'room'; room: RoomInfo; players: RoomPlayerInfo[]; requests: JoinRequestInfo[] }
  | { t: 'view'; handId: string; view: PlayerView }
  /** Whose turn it is, until when, and how many time chips they have used on this turn. */
  | { t: 'timer'; seat: number; deadline: number; chips: number }
  /** All-in players are choosing how many times to run it; picks so far, by seat. */
  | { t: 'runs'; handId: string; deadline: number; picks: Record<number, number> }
  | { t: 'hand'; history: HandHistory }
  | { t: 'summary'; results: ResultLine[] }
  | { t: 'emoji'; playerId: string; code: string }
  | { t: 'chat'; message: ChatMessage }
  | { t: 'chatLog'; messages: ChatMessage[] }
  | { t: 'history'; hands: HandHistory[] }
  | { t: 'error'; code: ErrorCode };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isKey = (v: unknown): v is string => typeof v === 'string' && KEY_PATTERN.test(v);
const isPassword = (v: unknown) => v === undefined || (typeof v === 'string' && v.length <= 64);
const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);

function parseAction(v: unknown): Action | null {
  if (!isObj(v)) return null;
  switch (v.type) {
    case 'fold':
    case 'check':
      return { type: v.type };
    case 'call':
    case 'bet':
      return isInt(v.amount) && v.amount > 0 ? { type: v.type, amount: v.amount } : null;
    case 'raise':
    case 'allIn':
      return isInt(v.to) && v.to > 0 ? { type: v.type, to: v.to } : null;
    default:
      return null;
  }
}

/**
 * Read one message from a browser. Anything unknown, malformed or too big is refused here,
 * before the room sees it.
 */
export function parseClientMsg(text: string): ClientMsg | { error: 'badMessage' | 'tooBig' } {
  if (new TextEncoder().encode(text).length > MAX_MESSAGE_BYTES) return { error: 'tooBig' };
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { error: 'badMessage' };
  }
  const bad = { error: 'badMessage' as const };
  if (!isObj(v) || typeof v.t !== 'string') return bad;
  switch (v.t) {
    case 'create': {
      const nickname = typeof v.nickname === 'string' ? cleanNickname(v.nickname) : null;
      if (!isKey(v.key) || !nickname || !isPassword(v.password)) return bad;
      return {
        t: 'create',
        key: v.key,
        nickname,
        settings: v.settings,
        ...(typeof v.password === 'string' && v.password ? { password: v.password } : {}),
      };
    }
    case 'join': {
      const nickname = typeof v.nickname === 'string' ? cleanNickname(v.nickname) : null;
      if (!isKey(v.key) || !nickname || typeof v.code !== 'string' || !isPassword(v.password))
        return bad;
      return {
        t: 'join',
        key: v.key,
        code: normaliseCode(v.code).slice(0, 16),
        nickname,
        ...(typeof v.password === 'string' && v.password ? { password: v.password } : {}),
      };
    }
    case 'resume':
      if (!isKey(v.key) || typeof v.code !== 'string' || !isRoomCode(normaliseCode(v.code)))
        return bad;
      return { t: 'resume', key: v.key, code: normaliseCode(v.code) };
    case 'sit':
      return isInt(v.seat) ? { t: 'sit', seat: v.seat } : bad;
    case 'sitOut':
    case 'back':
    case 'history':
    case 'leave':
      return { t: v.t };
    case 'rebuy': {
      const buyIns = v.buyIns ?? 1;
      return isInt(buyIns) && buyIns >= 1 && buyIns <= MAX_REBUY ? { t: 'rebuy', buyIns } : bad;
    }
    case 'timeChip':
      return isId(v.handId) ? { t: 'timeChip', handId: v.handId } : bad;
    case 'act': {
      const action = parseAction(v.action);
      return action && isId(v.handId) ? { t: 'act', handId: v.handId, action } : bad;
    }
    case 'runs':
      return isId(v.handId) && isInt(v.runs) && v.runs >= 1 && v.runs <= MAX_RUNS
        ? { t: 'runs', handId: v.handId, runs: v.runs }
        : bad;
    case 'host': {
      if (!HOST_COMMANDS.includes(v.cmd as HostCommand)) return bad;
      const msg: Extract<ClientMsg, { t: 'host' }> = { t: 'host', cmd: v.cmd as HostCommand };
      if (v.target !== undefined) {
        if (!isId(v.target)) return bad;
        msg.target = v.target;
      }
      if (v.blinds !== undefined) {
        const b = v.blinds;
        if (!isObj(b) || !isInt(b.smallBlind) || !isInt(b.bigBlind)) return bad;
        msg.blinds = { smallBlind: b.smallBlind, bigBlind: b.bigBlind };
      }
      return msg;
    }
    case 'emoji':
      return isEmojiCode(v.code) ? { t: 'emoji', code: v.code } : bad;
    case 'chat': {
      const text = typeof v.text === 'string' ? cleanChat(v.text) : null;
      return text ? { t: 'chat', text } : bad;
    }
    default:
      return bad;
  }
}
