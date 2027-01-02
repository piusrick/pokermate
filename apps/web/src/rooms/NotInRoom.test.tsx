import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, screen } from '@testing-library/react';
import { App } from '../App';
import { freshGame, renderWithApp } from '../test-utils';
import { setActiveRoom } from './key';

const OPEN = { name: 'Open the equity calculator' };

describe('no calculator or advice during a private room', () => {
  beforeEach(() => freshGame());
  afterEach(() => {
    cleanup();
    act(() => setActiveRoom(null));
  });

  it('closes the calculator and Spot analyser on joining, and opens them on leaving', async () => {
    for (const [path, title] of [
      ['/equity', 'Equity calculator'],
      ['/drills/spot', 'Spot analyser'],
      ['/drills/spot?hand=any', null],
      ['/drills/preflop-table', 'Preflop table'],
    ] as const) {
      const { unmount } = renderWithApp(<App />, path);
      if (title) await screen.findByRole('heading', { level: 1, name: title });
      act(() => setActiveRoom('ABC234'));
      expect(screen.getByTestId('room-blocked')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Back to the room' }).getAttribute('href')).toBe(
        '/rooms/ABC234',
      );
      act(() => setActiveRoom(null));
      expect(screen.queryByTestId('room-blocked')).toBeNull();
      unmount();
    }
  });

  it('takes the pop-up button off every screen, also when the room is in another tab', async () => {
    renderWithApp(<App />, '/');
    expect(screen.getByRole('button', OPEN)).toBeTruthy();
    // Another tab writes the same storage and this one hears about it.
    localStorage.setItem('pokermate.activeRoom', 'ABC234');
    act(() => void window.dispatchEvent(new StorageEvent('storage')));
    expect(screen.queryByRole('button', OPEN)).toBeNull();
  });
});
