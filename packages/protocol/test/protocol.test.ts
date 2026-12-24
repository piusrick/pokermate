import { describe, expect, it } from 'vitest';
import { seededRng } from '@pokermate/engine';
import {
  CHAT_MAX,
  CODE_ALPHABET,
  checkSettings,
  DEFAULT_ROOM_SETTINGS,
  EMOJI_CODES,
  generateRoomCode,
  isRoomCode,
  MAX_MESSAGE_BYTES,
  normaliseCode,
  parseClientMsg,
} from '../src/index';

const KEY = 'k'.repeat(40);

describe('protocol', () => {
  it('every client message type is checked; unknown types are refused', () => {
    const good = [
      { t: 'create', key: KEY, nickname: 'Ricky', settings: {} },
      { t: 'join', key: KEY, code: 'abc-def', nickname: 'Amy' },
      { t: 'resume', key: KEY, code: 'ABCDEF' },
      { t: 'sit', seat: 3 },
      { t: 'sitOut' },
      { t: 'back' },
      { t: 'rebuy' },
      { t: 'rebuy', buyIns: 3 },
      { t: 'timeChip', handId: 'h-1' },
      { t: 'act', handId: 'h-1', action: { type: 'call', amount: 300 } },
      { t: 'host', cmd: 'setBlinds', blinds: { smallBlind: 200, bigBlind: 400 } },
      { t: 'host', cmd: 'approveJoin', target: 'r1' },
      { t: 'emoji', code: EMOJI_CODES[0] },
      { t: 'chat', text: 'Nice hand!' },
      { t: 'history' },
      { t: 'leave' },
    ];
    for (const m of good) expect(parseClientMsg(JSON.stringify(m))).not.toHaveProperty('error');
    expect(
      parseClientMsg(JSON.stringify({ t: 'join', key: KEY, code: 'abc-def', nickname: 'A' })),
    ).toMatchObject({ code: 'ABCDEF' });
    for (const m of [
      { t: 'deal' },
      { t: 'rebuy', buyIns: 0 },
      { t: 'rebuy', buyIns: 1.5 },
      { t: 'rebuy', buyIns: 11 },
      { t: 'timeChip' },
      { t: 'host', cmd: 'giveChips' },
      { t: 'join', key: 'short', code: 'ABCDEF', nickname: 'A' },
      { t: 'sit', seat: 'two' },
      { t: 'host', cmd: 'remove', target: 'bad target!' },
      'just text',
      null,
    ])
      expect(parseClientMsg(JSON.stringify(m))).toEqual({ error: 'badMessage' });
    expect(parseClientMsg('{not json')).toEqual({ error: 'badMessage' });
  });

  it('a malformed action is refused, never passed on', () => {
    for (const action of [
      { type: 'call' },
      { type: 'raise', to: -5 },
      { type: 'bet', amount: 1.5 },
      { type: 'steal', to: 900 },
      { type: 'allIn', to: '9e9' },
    ])
      expect(parseClientMsg(JSON.stringify({ t: 'act', handId: 'h', action }))).toEqual({
        error: 'badMessage',
      });
    expect(
      parseClientMsg(JSON.stringify({ t: 'act', handId: 'h', action: { type: 'fold', x: 1 } })),
    ).toEqual({ t: 'act', handId: 'h', action: { type: 'fold' } });
  });

  it('oversized messages are refused', () => {
    const big = JSON.stringify({ t: 'emoji', code: 'x'.repeat(MAX_MESSAGE_BYTES) });
    expect(parseClientMsg(big)).toEqual({ error: 'tooBig' });
  });

  it('nicknames are cleaned like in Settings and limited to 20 characters', () => {
    const m = parseClientMsg(
      JSON.stringify({
        t: 'join',
        key: KEY,
        code: 'ABCDEF',
        nickname: '  Big\u0007  Rick\u200b ' + 'x'.repeat(30),
      }),
    );
    expect(m).toMatchObject({ nickname: ('Big Rick ' + 'x'.repeat(30)).slice(0, 20) });
    expect(
      parseClientMsg(JSON.stringify({ t: 'join', key: KEY, code: 'ABCDEF', nickname: ' \u0007 ' })),
    ).toEqual({ error: 'badMessage' });
  });

  it('emoji codes come only from data/rooms/emoji.json', () => {
    expect(EMOJI_CODES.length).toBeGreaterThan(4);
    expect(parseClientMsg(JSON.stringify({ t: 'emoji', code: 'moneyBag' }))).toEqual({
      error: 'badMessage',
    });
  });

  it('chat is one line of plain text, cleaned and limited to 200 characters', () => {
    const chat = (text: unknown) => parseClientMsg(JSON.stringify({ t: 'chat', text }));
    expect(chat('  well\n\nplayed\u0007 \u202eAmy ')).toEqual({
      t: 'chat',
      text: 'well played Amy',
    });
    expect(chat('打得好 👨‍👩‍👧')).toEqual({ t: 'chat', text: '打得好 👨‍👩‍👧' });
    expect(chat('😀'.repeat(CHAT_MAX + 20))).toEqual({ t: 'chat', text: '😀'.repeat(CHAT_MAX) });
    for (const blank of ['', '  \n ', '\u200b', '\u200d', 5, null, { a: 1 }])
      expect(chat(blank)).toEqual({ error: 'badMessage' });
  });

  it('room codes are 6 characters with no look-alikes, and 10,000 codes do not repeat', () => {
    for (const c of '0O1IL') expect(CODE_ALPHABET).not.toContain(c);
    const rng = seededRng('0123456789abcdef0123456789abcdef');
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const code = generateRoomCode(rng);
      expect(isRoomCode(code)).toBe(true);
      seen.add(code);
    }
    // 31^6 is about 887 million codes, so 10,000 should never collide.
    expect(seen.size).toBe(10_000);
    expect(normaliseCode(' abc-d e f')).toBe('ABCDEF');
    expect(isRoomCode('ABC0EF')).toBe(false);
  });

  it('room settings: defaults fill gaps; history days outside 30 to 90 and other bad values are refused', () => {
    expect(checkSettings({})).toEqual({ ok: true, settings: DEFAULT_ROOM_SETTINGS });
    expect(DEFAULT_ROOM_SETTINGS).toMatchObject({
      actionTimerSec: 30,
      timeChips: 4,
      rebuy: 'hostApproval',
      joinRule: 'waitForBigBlind',
      idleCloseMin: 120,
      historyDays: 30,
    });
    expect(checkSettings({ historyDays: 29 })).toEqual({ ok: false, problem: 'historyDays' });
    expect(checkSettings({ historyDays: 91 })).toEqual({ ok: false, problem: 'historyDays' });
    expect(checkSettings({ historyDays: 90 }).ok).toBe(true);
    expect(checkSettings({ tableSize: 11 })).toEqual({ ok: false, problem: 'tableSize' });
    expect(checkSettings({ smallBlind: 400, bigBlind: 300 })).toEqual({
      ok: false,
      problem: 'blinds',
    });
    expect(checkSettings({ startingStack: 1000 })).toEqual({ ok: false, problem: 'startingStack' });
    expect(checkSettings({ timeChips: 11 })).toEqual({ ok: false, problem: 'timeChips' });
    expect(checkSettings({ rebuy: 'buy' })).toEqual({ ok: false, problem: 'rebuy' });
    expect(checkSettings(null).ok).toBe(false);
  });
});
