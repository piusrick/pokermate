import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { replaySteps } from '@pokermate/engine';
import { App } from '../App';
import { db } from '../db/database';
import { HERO_SEAT } from '../game/setup';
import { useGame } from '../game/store';
import type { StoredHand } from '../game/summary';
import { freshGame, playHands, renderWithApp } from '../test-utils';

/** The first stored hand that reaches the river, and one where the hero acts. */
async function pick(): Promise<{ river: StoredHand; heroActs: StoredHand }> {
  const hands = await playHands(30);
  const river = hands.find(
    (h) => h.board.length === 5 && h.actions.some((a) => a.street === 'river'),
  );
  const heroActs = hands.find((h) => h.actions.some((a) => a.seat === HERO_SEAT));
  if (!river || !heroActs) throw new Error('no suitable hand in 30');
  return { river, heroActs };
}

const step = () => screen.getByTestId('replay-step').textContent;
const boardCards = () => screen.getByTestId('board').children.length;

describe('hand replayer', () => {
  beforeEach(() => {
    freshGame();
  });

  it('replayer steps forward and back and jumps to each street', async () => {
    const { river } = await pick();
    const total = river.actions.length;
    renderWithApp(<App />, `/history/${river.id}`);
    await screen.findByText('Hand replayer');
    expect(step()).toBe(`Step 0 of ${total}`);
    expect(boardCards()).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: /Forward/ }));
    expect(step()).toBe(`Step 1 of ${total}`);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(step()).toBe(`Step 2 of ${total}`);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.click(screen.getByRole('button', { name: /Back$/ }));
    expect(step()).toBe(`Step 0 of ${total}`);
    const states = replaySteps(river);
    for (const [name, cards] of [
      ['Flop', 3],
      ['Turn', 4],
      ['River', 5],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name }));
      const at = states.findIndex((s) => s.board.length >= cards);
      expect(step()).toBe(`Step ${at} of ${total}`);
      expect(boardCards()).toBe(cards);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Preflop' }));
    expect(boardCards()).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Go to end' }));
    expect(step()).toBe(`Step ${total} of ${total}`);
  });

  it('"show all cards" reveals bot cards; off by default', async () => {
    const { river } = await pick();
    renderWithApp(<App />, `/history/${river.id}`);
    await screen.findByText('Hand replayer');
    const bot = river.seats.find((s) => s.seat !== HERO_SEAT)!.seat;
    const botSeat = () => screen.getByTestId(`seat-${bot}`);
    const [c1] = river.holeCards[bot]!;
    expect(botSeat().querySelectorAll('[data-card]').length).toBe(0);
    fireEvent.click(screen.getByLabelText('Show all cards'));
    expect(botSeat().querySelectorAll('[data-card]').length).toBe(2);
    expect(botSeat().querySelector(`[data-card="${c1}"]`)).not.toBeNull();
    fireEvent.click(screen.getByLabelText('Show all cards'));
    expect(botSeat().querySelectorAll('[data-card]').length).toBe(0);
  });

  it('tags and notes are saved and survive a reload', async () => {
    const [hand] = await playHands(1);
    const view = renderWithApp(<App />, `/history/${hand!.id}`);
    await screen.findByText('Hand replayer');
    fireEvent.change(screen.getByLabelText('New tag'), { target: { value: 'big fold' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await screen.findByRole('button', { name: 'Remove tag big fold' });
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Too loose from UTG' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save notes' }));
    await screen.findByText('Saved');
    expect(await db().hands.get(hand!.id)).toMatchObject({
      tags: ['big fold'],
      notes: 'Too loose from UTG',
    });
    // "Reload": a new render reads everything back from the database.
    view.unmount();
    renderWithApp(<App />, `/history/${hand!.id}`);
    await screen.findByRole('button', { name: 'Remove tag big fold' });
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe(
      'Too loose from UTG',
    );
  });

  it('an arrow key pressed the moment the hand appears is not lost', async () => {
    const { river } = await pick();
    renderWithApp(<App />, `/history/${river.id}`);
    // Runs straight after the replayer is drawn, before React's later effects.
    const seen = new MutationObserver(() => {
      if (!screen.queryByText('Hand replayer')) return;
      seen.disconnect();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    });
    seen.observe(document.body, { childList: true, subtree: true });
    await screen.findByText(`Step 1 of ${river.actions.length}`);
  });

  it('"Play from here" starts a practice hand at the chosen decision with the same cards', async () => {
    const { heroActs } = await pick();
    const at = heroActs.actions.findIndex((a) => a.seat === HERO_SEAT);
    renderWithApp(<App />, `/history/${heroActs.id}`);
    await screen.findByText('Hand replayer');
    expect(screen.queryByRole('button', { name: 'Play from here' })).toBeNull();
    for (let i = 0; i < at; i++) fireEvent.keyDown(window, { key: 'ArrowRight' });
    const play = await screen.findByRole('button', { name: 'Play from here' });
    await act(async () => {
      fireEvent.click(play);
    });
    // Starting the practice hand saves to the database and runs the bots, which can take
    // longer than waitFor's 1-second default when the whole suite runs in parallel.
    await waitFor(() => expect(useGame.getState().handMeta?.practiceKind).toBe('playFromHere'), {
      timeout: 5000,
    });
    const h = useGame.getState().hand!;
    expect(h.actions.slice(0, at)).toEqual(heroActs.actions.slice(0, at));
    expect(h.players.find((p) => p.seat === HERO_SEAT)!.hole).toEqual(
      heroActs.holeCards[HERO_SEAT],
    );
    expect(heroActs.board.slice(0, h.board.length)).toEqual(h.board);
    await screen.findByTestId('seat-0');
  }, 20_000);
});
