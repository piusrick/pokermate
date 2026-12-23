import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { freshGame, renderWithApp } from '../test-utils';
import { EquityCalculator } from '../screens/EquityCalculator';
import {
  inlineCalcRunner,
  readCards,
  readPlayer,
  runJob,
  setCalcRunner,
  workerCalcRunner,
} from './equityCalc';

describe('equity calculator screen', () => {
  beforeEach(() => {
    freshGame();
    setCalcRunner(inlineCalcRunner);
  });
  afterEach(() => setCalcRunner(workerCalcRunner));

  it('reads cards and ranges as typed', () => {
    expect(readCards('as kd')).toEqual(['As', 'Kd']);
    expect(readCards('Ah, 7c, 2D')).toEqual(['Ah', '7c', '2d']);
    expect(readCards('Ax')).toBeNull();
    expect(readPlayer('askd')).toMatchObject({ player: { combos: [{ combo: ['As', 'Kd'] }] } });
    expect(readPlayer('AsAs')).toEqual({ problem: 'badCards' });
    const qq = readPlayer('QQ+, AKs');
    expect('player' in qq && qq.player.combos.length).toBe(3 * 6 + 4);
    const kq = readPlayer('KQo:0.5');
    expect('player' in kq && kq.player.combos.every((c) => c.weight === 0.5)).toBe(true);
    expect(readPlayer('ZZ')).toEqual({ problem: 'badRange' });
    expect(readPlayer(' ')).toEqual({ problem: 'empty' });
  });

  it('the calculator runs in a worker; the screen stays responsive and the run can be cancelled', async () => {
    renderWithApp(<EquityCalculator />, '/equity');
    fireEvent.change(screen.getByLabelText('Player 1'), { target: { value: 'AsKs' } });
    fireEvent.change(screen.getByLabelText('Player 2'), { target: { value: 'QQ,JJ,AKo,AQs' } });
    // A three-way preflop problem with ranges is Monte Carlo, in batches.
    fireEvent.click(screen.getByRole('button', { name: 'Add a player' }));
    fireEvent.change(screen.getByLabelText('Player 3'), { target: { value: '22+' } });
    fireEvent.change(screen.getByLabelText('Trials if not exact'), { target: { value: '250000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    expect(screen.getByRole('button', { name: 'Calculate' }).hasAttribute('disabled')).toBe(true);
    // Progress shows part-way, and the page still responds to typing.
    expect((await screen.findByTestId('eq-method')).textContent).toMatch(/of 250,000 trials/);
    fireEvent.change(screen.getByLabelText('Dead cards'), { target: { value: '2c' } });
    expect((screen.getByLabelText('Dead cards') as HTMLInputElement).value).toBe('2c');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Cancelled.')).toBeTruthy();
    const shown = screen.getByTestId('eq-method').textContent;
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.getByTestId('eq-method').textContent).toBe(shown);
    expect(screen.getByRole('button', { name: 'Calculate' }).hasAttribute('disabled')).toBe(false);
  });

  it('hand vs range on the flop runs exact and shows the count and bars', async () => {
    renderWithApp(<EquityCalculator />, '/equity');
    fireEvent.change(screen.getByLabelText('Player 1'), { target: { value: 'AhKh' } });
    fireEvent.change(screen.getByLabelText('Player 2'), { target: { value: 'QQ,JJ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pick Board' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Board' }), {
      target: { value: 'Kd 7s 2c' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    await waitFor(() => expect(screen.getByTestId('eq-method').textContent).toMatch(/^Exact: /));
    const a = parseFloat(screen.getByTestId('eq-1').textContent!);
    const b = parseFloat(screen.getByTestId('eq-2').textContent!);
    expect(a).toBeGreaterThan(80);
    expect(a + b).toBeCloseTo(100, 0);
    expect(screen.getAllByRole('meter')).toHaveLength(2);
  });

  it('invalid input (duplicate card, empty range) is explained, not crashed on', async () => {
    renderWithApp(<EquityCalculator />, '/equity');
    fireEvent.change(screen.getByLabelText('Player 1'), { target: { value: 'AsKs' } });
    fireEvent.change(screen.getByLabelText('Player 2'), { target: { value: 'AsQd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The same card is used twice.');
    fireEvent.change(screen.getByLabelText('Player 2'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Player 2: enter two cards or a range.',
    );
    fireEvent.change(screen.getByLabelText('Player 2'), { target: { value: 'AA' } });
    fireEvent.change(screen.getByLabelText('Dead cards'), { target: { value: 'Ah Ad Ac' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/no hands left/);
    fireEvent.click(screen.getByRole('button', { name: 'Pick Board' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Board' }), {
      target: { value: 'Kx' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Board/);
  });

  it('the worker job yields progress batches and a final result', () => {
    const job = {
      request: {
        players: [readPlayer('AsKs'), readPlayer('22+'), readPlayer('AQs+')].map((r) =>
          'player' in r ? r.player : { combos: [] },
        ),
        board: [],
        dead: [],
      },
      trials: 25_000,
      seed: '0'.repeat(31) + '5',
    };
    const messages = [...runJob(job)];
    expect(messages.map((m) => (m.kind === 'progress' ? m.progress.samples : -1))).toEqual([
      10_000, 20_000, 25_000,
    ]);
    expect(messages.at(-1)).toMatchObject({ progress: { done: true, exact: false } });
  });
});
