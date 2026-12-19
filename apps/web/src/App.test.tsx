import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { App } from './App';
import { createI18n } from './i18n';
import { LANGUAGE_STORAGE_KEY } from './language';

function renderApp() {
  const i18n = createI18n('en');
  render(
    <I18nextProvider i18n={i18n}>
      <App />
    </I18nextProvider>,
  );
}

describe('app shell', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('shows the shell in English by default', () => {
    renderApp();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('PokerMate');
    expect(screen.getByText("No-Limit Hold'em practice")).toBeTruthy();
  });

  it('switches to Simplified Chinese, then Traditional Chinese, then back to English', () => {
    renderApp();

    fireEvent.click(screen.getByRole('button', { name: '简体中文' }));
    expect(screen.getByText('无限注德州扑克练习')).toBeTruthy();
    expect(document.documentElement.lang).toBe('zh-Hans');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('zh-Hans');
    expect(screen.getByRole('button', { name: '简体中文' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: '繁體中文' }));
    expect(screen.getByText('無限注德州撲克練習')).toBeTruthy();
    expect(document.documentElement.lang).toBe('zh-Hant');

    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect(screen.getByText("No-Limit Hold'em practice")).toBeTruthy();
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });
});
