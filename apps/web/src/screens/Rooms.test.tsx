import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyAction,
  chooseRuns,
  createHand,
  handHistory,
  legalActions,
  playerView,
  type HandState,
} from '@pokermate/engine';
import {
  DEFAULT_ROOM_SETTINGS,
  historyForSeat,
  type ChatMessage,
  type ClientMsg,
  type RoomPlayerInfo,
  type ServerMsg,
} from '@pokermate/protocol';
import type { Language } from '@pokermate/shared';
import { App } from '../App';
import { useCoachSettings } from '../coach/settings';
import { db } from '../db/database';
import { resources } from '../allLocales';
import { saveRoomHand } from '../rooms/history';
import { setRoomDeps, useRoom } from '../rooms/store';
import type { SocketHandlers } from '../rooms/socket';
import { freshGame, playHands, renderWithApp } from '../test-utils';

/** A stand-in room server: records what the page sends and lets the test answer. */
function fakeServer() {
  const sent: ClientMsg[] = [];
  let handlers: SocketHandlers | null = null;
  setRoomDeps({
    socket: (h) => {
      handlers = h;
      queueMicrotask(() => h.onOpen());
      return { send: (m) => sent.push(m), close: () => undefined };
    },
    setTimeout: () => 0,
  });
  return {
    sent,
    push: (msg: ServerMsg) => act(() => handlers!.onMessage(msg)),
  };
}

const CODE = 'ABC234';
const players = (): RoomPlayerInfo[] =>
  ['Ricky', 'Amy'].map((nickname, seat) => ({
    playerId: `p${seat}`,
    nickname,
    seat,
    stack: 30000,
    status: 'active',
    connected: true,
    timeChipsLeft: 4,
    rebuyRequested: 0,
    autoRebuy: 1,
    rebuys: seat,
  }));

/** A two-player room hand, dealt with the engine, as the server would run it. */
function roomHand() {
  return createHand(
    {
      tableSize: 6,
      buttonSeat: 0,
      runChoice: true,
      smallBlind: 150,
      bigBlind: 300,
      seats: players().map((p) => ({
        seat: p.seat!,
        name: p.nickname,
        isHero: false,
        playerId: p.playerId,
        stack: 30000,
      })),
      meta: {
        id: 'room-hand-1',
        sessionId: 'room-1',
        mode: 'room',
        startedAt: '2026-12-21T00:00:00Z',
      },
    },
    { seed: 'ab'.repeat(16) },
  );
}

/** Join as Ricky (p0, the host) and show a hand in progress. */
async function inRoom(server: ReturnType<typeof fakeServer>) {
  await openRoom(server);
  const hand = roomHand();
  server.push({ t: 'view', handId: 'room-hand-1', view: playerView(hand, 0) });
  await screen.findByTestId('room-code');
}

const roomMsg = (
  list: RoomPlayerInfo[],
  room: Partial<Extract<ServerMsg, { t: 'room' }>['room']> = {},
): ServerMsg => ({
  t: 'room',
  room: {
    code: CODE,
    status: 'running',
    settings: DEFAULT_ROOM_SETTINGS,
    hasPassword: false,
    hostPlayerId: 'p0',
    nextBlinds: null,
    maxRebuy: 1,
    ...room,
  },
  players: list,
  requests: [],
});

/** Join as Ricky (p0, the host), before any hand. */
async function openRoom(server: ReturnType<typeof fakeServer>) {
  renderWithApp(<App />, `/rooms/${CODE}`);
  await screen.findByRole('heading', { name: 'Private rooms' });
  act(() => useRoom.getState().resume(CODE));
  await act(() => Promise.resolve());
  server.push({ t: 'joined', playerId: 'p0', code: CODE });
  server.push(roomMsg(players()));
}

/** The same hand with both players all-in before the flop. */
function allInHand(): HandState {
  let s = roomHand();
  while (s.status === 'betting') {
    const { allIn, call } = legalActions(s)!;
    const r = applyAction(
      s,
      allIn ? { type: 'allIn', to: allIn.to } : { type: 'call', amount: call!.amount },
    );
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
  return s;
}

describe('Rooms screens', () => {
  beforeEach(() => {
    freshGame();
    localStorage.clear();
    useRoom.getState().reset();
  });
  afterEach(() => useRoom.getState().reset());

  it('the lobby opens with two choices, Create a room and Join a room, each opening its own form', async () => {
    renderWithApp(<App />, '/rooms');
    const create = await screen.findByRole('button', { name: /^Create a room/ });
    const join = screen.getByRole('button', { name: /^Join a room/ });
    expect(create.className).not.toBe(join.className); // different colours
    expect(screen.queryByRole('form')).toBeNull();
    fireEvent.click(join);
    expect(screen.getByRole('form', { name: 'Join a room' })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Create a room' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: /^Create a room/ }));
    expect(screen.getByRole('form', { name: 'Create a room' })).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Join a room' })).toBeNull();
  });

  it('the lobby create form checks every field, then shows the code and share link', async () => {
    const server = fakeServer();
    renderWithApp(<App />, '/rooms');
    fireEvent.click(await screen.findByRole('button', { name: /^Create a room/ }));
    const form = await screen.findByRole('form', { name: 'Create a room' });
    const f = within(form);
    fireEvent.change(f.getByLabelText('Your nickname'), { target: { value: 'Ricky' } });
    const fields: [string, string][] = [
      ['Seats', '11'],
      ['Starting stack (chips)', '0'],
      ['Big blind (chips)', '100'],
      ['Action timer (seconds)', '5'],
      ['Time chips per player', '11'],
      ['Close after this many idle minutes', '0'],
      ['Keep room hands for (days after the room closes)', '10'],
    ];
    for (const [label, bad] of fields) {
      const input = f.getByLabelText(label);
      const good = (input as HTMLInputElement).value;
      fireEvent.change(input, { target: { value: bad } });
      fireEvent.submit(form);
      expect(screen.getByRole('alert').textContent, label).toContain('Please check');
      fireEvent.change(input, { target: { value: good } });
    }
    expect(server.sent).toEqual([]);
    fireEvent.click(f.getByRole('button', { name: 'Create room' }));
    await act(() => Promise.resolve());
    expect(server.sent[0]).toMatchObject({ t: 'create', nickname: 'Ricky' });
    server.push({ t: 'joined', playerId: 'p0', code: CODE });
    server.push({
      t: 'room',
      room: {
        code: CODE,
        status: 'waiting',
        settings: DEFAULT_ROOM_SETTINGS,
        hasPassword: false,
        hostPlayerId: 'p0',
        nextBlinds: null,
        maxRebuy: 1,
      },
      players: players().slice(0, 1),
      requests: [],
    });
    expect((await screen.findByTestId('room-code')).textContent).toContain(CODE);
    expect(screen.getByRole('button', { name: 'Copy invite link' })).toBeTruthy();
    expect(localStorage.getItem('pokermate.hostedRooms') ?? '').toContain(CODE);
  });

  it('a room server that cannot be reached returns to the lobby with a note, not "Connecting" for ever', async () => {
    setRoomDeps({
      socket: (h) => {
        queueMicrotask(() => h.onClose());
        return { send: () => undefined, close: () => undefined };
      },
    });
    renderWithApp(<App />, `/rooms/${CODE}`);
    const form = within(await screen.findByRole('form', { name: 'Join a room' }));
    fireEvent.change(form.getByLabelText('Your nickname'), { target: { value: 'Amy' } });
    fireEvent.click(form.getByRole('checkbox', { name: 'I am 18 or over' }));
    fireEvent.click(form.getByRole('button', { name: 'Ask to join' }));
    expect((await screen.findByRole('alert')).textContent).toContain("Can't reach the room server");
    expect(screen.getByRole('form', { name: 'Join a room' })).toBeTruthy();
    expect(screen.queryByText('Connecting…')).toBeNull();
  });

  it('a saved room that cannot be reached can be forgotten, so the calculator is not locked for ever', async () => {
    localStorage.setItem('pokermate.activeRoom', CODE);
    setRoomDeps({
      socket: (h) => {
        queueMicrotask(() => h.onClose());
        return { send: () => undefined, close: () => undefined };
      },
    });
    renderWithApp(<App />, '/rooms');
    fireEvent.click(await screen.findByRole('button', { name: 'Forget this room' }));
    expect(screen.queryByRole('button', { name: 'Forget this room' })).toBeNull();
    expect(localStorage.getItem('pokermate.activeRoom')).toBeNull();
  });

  it('opening a share link fills in the code', async () => {
    renderWithApp(<App />, `/rooms/${CODE.toLowerCase()}`);
    const form = await screen.findByRole('form', { name: 'Join a room' });
    expect((within(form).getByLabelText(/^Room code/) as HTMLInputElement).value).toBe(CODE);
  });

  it('joining asks for 18+ and shows what the server stores', async () => {
    const server = fakeServer();
    renderWithApp(<App />, `/rooms/${CODE}`);
    const form = within(await screen.findByRole('form', { name: 'Join a room' }));
    fireEvent.change(form.getByLabelText('Your nickname'), { target: { value: 'Amy' } });
    expect(form.getByText(/stores your nickname/)).toBeTruthy();
    const ask = form.getByRole('button', { name: 'Ask to join' }) as HTMLButtonElement;
    expect(ask.disabled).toBe(true);
    fireEvent.click(form.getByRole('checkbox', { name: 'I am 18 or over' }));
    expect(ask.disabled).toBe(false);
    fireEvent.click(ask);
    await act(() => Promise.resolve());
    expect(server.sent[0]).toMatchObject({ t: 'join', code: CODE, nickname: 'Amy' });
    server.push({ t: 'waiting' });
    expect(await screen.findByText('Waiting for the host')).toBeTruthy();
  });

  it('the room shows a chip count: rebuys, chips in, stack and net for each seated player', async () => {
    const server = fakeServer();
    await inRoom(server);
    const ledger = within(screen.getByTestId('room-ledger'));
    const rows = ledger.getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      'Ricky030,00030,0000',
      'Amy160,00030,000-30,000',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Big blinds (e.g. 100bb)' }));
    expect(within(screen.getByTestId('room-ledger')).getAllByRole('row')[2]!.textContent).toBe(
      'Amy1200bb100bb-100bb',
    );
    server.push({
      t: 'summary',
      results: [
        {
          playerId: 'p0',
          nickname: 'Ricky',
          rebuys: 0,
          chipsIn: 30000,
          stack: 60000,
          net: 30000,
          bb: 100,
        },
        {
          playerId: 'p1',
          nickname: 'Amy',
          rebuys: 1,
          chipsIn: 60000,
          stack: 30000,
          net: -30000,
          bb: -100,
        },
      ],
    });
    const summary = within(await screen.findByTestId('room-summary'));
    expect(summary.getAllByRole('row').map((r) => r.textContent)).toEqual([
      'PlayerRebuysChips inStackNetNet (bb)',
      'Ricky030,00060,000+30,000+100.0',
      'Amy160,00030,000-30,000-100.0',
    ]);
    expect(screen.getByText(/nothing is owed/)).toBeTruthy();
  });

  describe('chat', () => {
    const chat = () => within(screen.getByTestId('room-chat'));
    const box = () => chat().getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    const lines = () =>
      chat()
        .queryAllByRole('listitem')
        .map((li) => li.textContent);
    const from = (id: number, who: 0 | 1, text: string): ServerMsg => ({
      t: 'chat',
      message: { id, playerId: `p${who}`, nickname: ['Ricky', 'Amy'][who]!, text },
    });

    it('sends what is typed, shows both sides, and puts the message in the speech bubble', async () => {
      const server = fakeServer();
      await inRoom(server);
      expect(chat().getByText('No messages yet. Say hello.')).toBeTruthy();
      const send = chat().getByRole('button', { name: 'Send' }) as HTMLButtonElement;
      expect(send.disabled).toBe(true);
      fireEvent.change(box(), { target: { value: ' good  luck ' } });
      fireEvent.submit(box().form!);
      fireEvent.submit(box().form!); // a second press while it is on its way sends nothing more
      expect(server.sent.filter((m) => m.t === 'chat')).toEqual([{ t: 'chat', text: 'good luck' }]);
      expect(box().value).toBe(' good  luck '); // kept until the server has it
      server.push(from(1, 0, 'good luck'));
      expect(box().value).toBe('');
      server.push(from(2, 1, 'you too, and a long line that will not fit a bubble'));
      expect(lines()).toEqual([
        'Yougood luck',
        'Amyyou too, and a long line that will not fit a bubble',
      ]);
      expect(screen.getByTestId('remark-1').textContent).toBe('you too, and a long…');
    });

    it('typing in the chat never plays the hand: Enter sends, F does not fold', async () => {
      const server = fakeServer();
      await inRoom(server);
      expect(screen.getByTestId('action-bar')).toBeTruthy();
      // Open the raise box, so that Enter outside the chat would confirm the raise.
      fireEvent.keyDown(window, { key: 'r' });
      for (const key of ['f', 'c', 'r', 'Enter']) fireEvent.keyDown(box(), { key });
      expect(server.sent.filter((m) => m.t === 'act')).toEqual([]);
      fireEvent.keyDown(window, { key: 'Enter' });
      expect(server.sent.filter((m) => m.t === 'act')).toHaveLength(1);
    });

    it('a refused message stays in the box with a note', async () => {
      const server = fakeServer();
      await inRoom(server);
      fireEvent.change(box(), { target: { value: 'six' } });
      fireEvent.submit(box().form!);
      server.push({ t: 'error', code: 'chatTooFast' });
      expect(chat().getByRole('alert').textContent).toContain('too quickly');
      expect(box().value).toBe('six');
      fireEvent.submit(box().form!);
      server.push(from(1, 0, 'six'));
      expect(chat().queryByRole('alert')).toBeNull();
      expect(box().value).toBe('');
    });

    it('a web address or HTML in a message stays plain text', async () => {
      const server = fakeServer();
      await inRoom(server);
      server.push(from(1, 1, 'https://example.com <b>hi</b>'));
      expect(lines()).toEqual(['Amyhttps://example.com <b>hi</b>']);
      expect(document.querySelectorAll('a[href^="http"], [data-testid=room-chat] b')).toHaveLength(
        0,
      );
    });

    it('earlier chat counts as read on entering; what arrives during a dropped connection does not', async () => {
      const server = fakeServer();
      act(() => useRoom.getState().resume(CODE)); // no room screen, so nothing is seen
      const line = (id: number) => (from(id, 1, `m${id}`) as { message: ChatMessage }).message;
      server.push({ t: 'joined', playerId: 'p0', code: CODE });
      server.push({ t: 'chatLog', messages: [line(1), line(2)] });
      expect(useRoom.getState().chatSeen).toBe(2);
      server.push({ t: 'joined', playerId: 'p0', code: CODE });
      server.push({ t: 'chatLog', messages: [line(1), line(2), line(3)] });
      expect(useRoom.getState().chatSeen).toBe(2);
      expect(useRoom.getState().chat).toHaveLength(3);
    });
  });

  it('out of chips: pick how many starting stacks, up to the chip leader, then ask the host', async () => {
    const server = fakeServer();
    await inRoom(server);
    expect(screen.queryByTestId('rebuy')).toBeNull();
    const [me, amy] = players() as [RoomPlayerInfo, RoomPlayerInfo];
    const bust = { ...me, stack: 0 };
    const guest = { hostPlayerId: 'p1', maxRebuy: 3 };
    server.push(roomMsg([bust, { ...amy, stack: 95_000 }], guest));
    const box = within(screen.getByTestId('rebuy'));
    const more = box.getByRole<HTMLButtonElement>('button', { name: 'One more' });
    expect(box.getByRole<HTMLButtonElement>('button', { name: 'One fewer' }).disabled).toBe(true);
    fireEvent.click(more);
    fireEvent.click(more);
    expect(more.disabled).toBe(true);
    // The chip leader loses a pot while the picker is open: the amount comes down too.
    server.push(roomMsg([bust, { ...amy, stack: 65_000 }], { ...guest, maxRebuy: 2 }));
    fireEvent.click(box.getByRole('button', { name: 'Rebuy 60,000' }));
    expect(server.sent.at(-1)).toEqual({ t: 'rebuy', buyIns: 2 });
    server.push(roomMsg([{ ...bust, rebuyRequested: 2 }, amy], { ...guest, maxRebuy: 2 }));
    expect(screen.getByTestId('rebuy-asked').textContent).toContain('60,000');
    expect(screen.queryByTestId('rebuy')).toBeNull();
  });

  it('the host sees how many chips a rebuy request is for', async () => {
    const server = fakeServer();
    await inRoom(server);
    const [me, amy] = players() as [RoomPlayerInfo, RoomPlayerInfo];
    server.push(roomMsg([me, { ...amy, stack: 0, rebuyRequested: 2 }]));
    fireEvent.click(screen.getByRole('button', { name: 'Approve rebuy for Amy: 60,000' }));
    expect(server.sent.at(-1)).toMatchObject({ t: 'host', cmd: 'approveRebuy', target: 'p1' });
  });

  it('automatic rebuys: the size of the next one can be set while still holding chips', async () => {
    const server = fakeServer();
    await inRoom(server);
    const auto = { settings: { ...DEFAULT_ROOM_SETTINGS, rebuy: 'auto' as const } };
    server.push(roomMsg(players(), auto));
    const box = within(screen.getByTestId('auto-rebuy'));
    fireEvent.click(box.getByRole('button', { name: 'One more' }));
    expect(server.sent.at(-1)).toEqual({ t: 'rebuy', buyIns: 2 });
  });

  it('time chips: on my turn one tap spends one, and the longer time is shown', async () => {
    const server = fakeServer();
    await inRoom(server);
    const handId = 'room-hand-1';
    const deadline = Date.now() + 20_000;
    expect(screen.getByTestId('room-players').textContent).toContain('Time chips: 4');
    // Another player's turn: no button.
    server.push({ t: 'timer', seat: 1, deadline, chips: 0 });
    server.push({ t: 'view', handId, view: { ...playerView(roomHand(), 1), legal: null } });
    expect(screen.queryByRole('button', { name: /^Time chip/ })).toBeNull();
    server.push({ t: 'view', handId, view: playerView(roomHand(), 0) });
    server.push({ t: 'timer', seat: 0, deadline, chips: 0 });
    const use = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Time chip: \+30 s/ });
    fireEvent.click(use());
    fireEvent.click(use()); // a double tap spends one
    expect(server.sent.filter((m) => m.t === 'timeChip')).toEqual([{ t: 'timeChip', handId }]);
    const [me, amy] = players() as [RoomPlayerInfo, RoomPlayerInfo];
    server.push({ t: 'timer', seat: 0, deadline: deadline + 30_000, chips: 1 });
    server.push(roomMsg([{ ...me, timeChipsLeft: 3 }, amy]));
    expect(screen.getByTestId('room-timer').textContent).toMatch(
      /^You: (49|50|51) s \(time chip used/,
    );
    expect(use().disabled).toBe(false);
    expect(use().textContent).toContain('3 left');
    server.push(roomMsg([{ ...me, timeChipsLeft: 0 }, amy]));
    expect(screen.queryByRole('button', { name: /^Time chip/ })).toBeNull();
  });

  it('all-in: both players pick how many times to run it, then every board and its winner is shown', async () => {
    const server = fakeServer();
    await inRoom(server);
    const hand = allInHand();
    const handId = 'room-hand-1';
    const deadline = Date.now() + 15_000;
    server.push({ t: 'view', handId, view: playerView(hand, 0) });
    server.push({ t: 'runs', handId, deadline, picks: {} });
    const panel = within(screen.getByTestId('run-choice'));
    expect(screen.getByTestId('run-picks').textContent).toBe('You: choosing…Amy: choosing…');
    fireEvent.click(panel.getByRole('button', { name: 'Twice' }));
    expect(server.sent.at(-1)).toEqual({ t: 'runs', handId, runs: 2 });
    server.push({ t: 'runs', handId, deadline, picks: { 0: 2, 1: 3 } });
    expect(screen.getByTestId('run-picks').textContent).toBe('You: TwiceAmy: Three times');
    expect(panel.getByRole('button', { name: 'Twice' }).getAttribute('aria-pressed')).toBe('true');

    const r = chooseRuns(hand, 2);
    if (!r.ok) throw new Error(r.error.message);
    server.push({ t: 'view', handId, view: playerView(r.state, 0) });
    expect(screen.queryByTestId('run-choice')).toBeNull();
    const { boards, pots } = r.state.result!;
    for (const [i, board] of boards!.entries()) {
      const row = screen.getByTestId(`board-${i + 1}`);
      const shown = [...row.querySelectorAll('[data-card]')].map((e) =>
        e.getAttribute('data-card'),
      );
      expect(shown).toEqual(board);
      const names = pots[i]!.winners.map((w) => (w === 0 ? 'You' : 'Amy')).join(', ');
      expect(row.textContent).toContain(`Board ${i + 1} winner: ${names}`);
    }
    // No single hand is named or dimmed: each board has its own winner.
    expect(document.querySelectorAll('[data-card].brightness-60')).toHaveLength(0);
    const log = document.body.textContent;
    expect(log).toContain('Board 1: ');
    expect(log).toContain('Board 2: ');
    expect(log).not.toContain('River: ');
  });

  it('a player who is not in the all-in watches the choice but cannot pick', async () => {
    const server = fakeServer();
    await inRoom(server);
    const handId = 'room-hand-1';
    const view = playerView(allInHand(), 0);
    view.players[0]!.folded = true;
    server.push({ t: 'view', handId, view });
    server.push({ t: 'runs', handId, deadline: Date.now() + 15_000, picks: {} });
    const panel = within(screen.getByTestId('run-choice'));
    expect(panel.getByText(/are choosing/)).toBeTruthy();
    expect(panel.queryByRole('button')).toBeNull();
  });

  it('the coach cannot be opened in a room by button, shortcut (C) or settings', async () => {
    await useCoachSettings.getState().setMode('always');
    const server = fakeServer();
    await inRoom(server);
    expect(screen.getByText('The coach is off in private rooms, so games stay fair.')).toBeTruthy();
    expect(screen.queryByTestId('coach-panel')).toBeNull();
    expect(screen.queryByRole('button', { name: /coach/i })).toBeNull();
    fireEvent.keyDown(window, { key: 'c' });
    fireEvent.keyDown(window, { key: 'h' });
    expect(screen.queryByTestId('coach-panel')).toBeNull();
    expect(screen.queryByTestId('coach-advice')).toBeNull();
  });

  it('room hands appear in History marked Room and are left out of Stats and the leak finder', async () => {
    await playHands(2);
    const folded = applyAction(roomHand(), { type: 'fold' });
    if (!folded.ok) throw new Error(folded.error.message);
    const hand = handHistory(folded.state);
    await saveRoomHand(historyForSeat(hand, 1), 'p1');
    const stored = await db().hands.get('room-hand-1');
    expect(stored?.mode).toBe('room');
    expect(stored?.heroSeat).toBe(1);
    // Only my own cards are kept.
    expect(Object.keys(stored?.holeCards ?? {})).toEqual(['1']);

    const history = renderWithApp(<App />, '/history');
    expect(await screen.findAllByTestId('room-badge')).toHaveLength(1);
    history.unmount();
    renderWithApp(<App />, '/stats');
    expect((await screen.findByTestId('stats-hands')).textContent).toBe('2');
  });

  it.each(['en', 'zh-Hans', 'zh-Hant'] as Language[])(
    'no Rooms screen shows a money value or payment link (%s)',
    async (language) => {
      const text = JSON.stringify(resources[language]!.common.rooms);
      const money =
        /(\$|A\$|AUD|USD|€|£|¥)\s?\d|\b(deposit|withdraw|cash ?out|buy chips|purchase|pay now)\b|美元|澳元|人民幣|人民币|充值|提現|提现|儲值|付款/i;
      expect(text).not.toMatch(money);
      expect(text).not.toMatch(/https?:/);
      fakeServer();
      renderWithApp(<App />, '/rooms', language);
      for (const pick of [0, 1]) {
        const choice = await screen.findByTestId('room-choice');
        expect(document.body.textContent).not.toMatch(money);
        fireEvent.click(within(choice).getAllByRole('button')[pick]!);
        await screen.findByRole('form');
        expect(document.body.textContent).not.toMatch(money);
        expect(document.querySelectorAll('a[href^="http"]')).toHaveLength(0);
        fireEvent.click(
          screen
            .getAllByRole('button')
            .find((b) => b.textContent === resources[language]!.common.rooms.choice.back)!,
        );
      }
    },
  );
});
