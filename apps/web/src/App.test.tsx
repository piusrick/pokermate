import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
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
    expect(nav.querySelectorAll('a').length).toBe(7);
    for (const name of ['Home', 'Play', 'Rooms', 'Drills', 'History', 'Stats', 'Settings']) {
      expect(screen.getByRole('link', { name: new RegExp(name) })).toBeTruthy();
    }
  });

  it('shows a coming-soon note for later screens', () => {
    renderWithApp(<App />, '/settings');
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
    expect(screen.getByText('Coming soon')).toBeTruthy();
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
