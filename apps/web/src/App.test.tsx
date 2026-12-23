import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { App } from './App';
import { LANGUAGE_STORAGE_KEY } from './language';
import { freshGame, renderWithApp } from './test-utils';

describe('app shell', () => {
  beforeEach(() => {
    localStorage.clear();
    freshGame();
  });
  afterEach(cleanup);

  it('shows the shell in English by default', () => {
    renderWithApp(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome to PokerMate');
    expect(screen.getByText('Play money only')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play 6-max' })).toBeTruthy();
  });

  it('has a sidebar with every main screen', () => {
    renderWithApp(<App />);
    const nav = screen.getByRole('navigation', { name: 'Main menu' });
    expect(nav.querySelectorAll('a').length).toBe(8);
    for (const name of [
      'Home',
      'Play',
      'Rooms',
      'Drills',
      'Equity calculator',
      'History',
      'Stats',
      'Settings',
    ]) {
      expect(screen.getByRole('link', { name: new RegExp(name) })).toBeTruthy();
    }
  });

  it('the calculator button opens a pop-up over the screen; private rooms do not have it', async () => {
    const { unmount } = renderWithApp(<App />, '/settings');
    fireEvent.click(await screen.findByRole('button', { name: 'Open the equity calculator' }));
    const popup = within(screen.getByRole('dialog', { name: 'Equity calculator' }));
    fireEvent.change(await popup.findByLabelText('Player 1'), { target: { value: 'AhAd' } });
    fireEvent.click(popup.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open the equity calculator' }));
    expect(screen.getByLabelText<HTMLInputElement>('Player 1').value).toBe('AhAd');
    unmount();
    renderWithApp(<App />, '/rooms');
    await screen.findByRole('heading', { level: 1, name: 'Private rooms' });
    expect(screen.queryByRole('button', { name: 'Open the equity calculator' })).toBeNull();
  });

  it('opens the private rooms lobby', async () => {
    renderWithApp(<App />, '/rooms');
    expect(await screen.findByRole('heading', { level: 1, name: 'Private rooms' })).toBeTruthy();
  });

  it('switches to Simplified Chinese, then Traditional Chinese, then back to English', () => {
    renderWithApp(<App />);

    fireEvent.click(screen.getByRole('button', { name: '简体中文' }));
    expect(screen.getByRole('heading', { level: 1, name: '欢迎来到 PokerMate' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('zh-Hans');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('zh-Hans');
    expect(screen.getByRole('button', { name: '简体中文' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: '繁體中文' }));
    expect(screen.getByRole('heading', { level: 1, name: '歡迎來到 PokerMate' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('zh-Hant');

    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect(screen.getByText('Play money only')).toBeTruthy();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });
});
