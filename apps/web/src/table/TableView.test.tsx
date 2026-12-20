import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { applyAction, createHand, playerView } from '@pokermate/engine';
import { TableView } from './TableView';
import { renderWithApp } from '../test-utils';

describe('table view', () => {
  afterEach(cleanup);

  it('after the hand, shows stacks with the pot paid out and marks the winner', () => {
    const seats = [0, 1].map((seat) => ({
      seat,
      name: `p${seat}`,
      isHero: seat === 0,
      stack: 10_000,
    }));
    const start = createHand(
      { tableSize: 2, buttonSeat: 0, seats },
      { seed: '0123456789abcdef0123456789abcdef' },
    );
    const r = applyAction(start, { type: 'fold' }); // button / small blind folds
    if (!r.ok) throw new Error(r.error.message);
    renderWithApp(
      <TableView
        view={playerView(r.state, 0)}
        tableSize={2}
        botProfiles={{ 1: 'tag' }}
        thinking={false}
      />,
    );
    expect(screen.getByTestId('stack-0').textContent).toBe('99.5bb');
    expect(screen.getByTestId('stack-1').textContent).toBe('100.5bb');
    // The big blind's unmatched 0.5bb is returned, so the pot won is 1bb.
    expect(screen.getByText('Wins 1bb')).toBeTruthy();
    expect(screen.getByText('Tight-aggressive')).toBeTruthy();
  });
});
