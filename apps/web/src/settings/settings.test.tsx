import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../App';
import { db, SCHEMA_VERSION } from '../db/database';
import { freshGame, playHands, renderWithApp } from '../test-utils';
import { Card } from '../table/Card';
import { DEFAULT_PREFERENCES, cleanNickname, resetSettingsStore, useSettings } from './store';
import { BACKUP_TABLES, checkBackup, exportBackup, importBackup, resetAllData } from './backup';
import { useCoachSettings } from '../coach/settings';
import { useRangePacks, STARTER_PACK } from '../drills/packs';
import { Settings } from '../screens/Settings';
import { About, GAMBLING_HELP_URL } from '../screens/About';

const s = () => useSettings.getState();

describe('settings', () => {
  beforeEach(() => {
    localStorage.clear();
    freshGame();
    document.documentElement.className = '';
  });

  it('settings: every option is saved and restored after a reload', async () => {
    await s().load();
    expect(s().theme).toBe('system');
    await s().set({
      theme: 'dark',
      fourColour: true,
      motion: 'fast',
      sound: true,
      defaultStackBb: 150,
      defaultBotDelayMs: 300,
      nickname: 'Ricky',
    });
    await useCoachSettings.getState().setMode('review');
    resetSettingsStore();
    expect(s().theme).toBe('system');
    await s().load();
    await useCoachSettings.getState().load();
    expect({ ...s(), loaded: undefined, load: undefined, set: undefined }).toMatchObject({
      theme: 'dark',
      fourColour: true,
      motion: 'fast',
      sound: true,
      defaultStackBb: 150,
      defaultBotDelayMs: 300,
      nickname: 'Ricky',
    });
    expect(useCoachSettings.getState().mode).toBe('review');
    // Out-of-range values are clamped, not stored as given.
    await s().set({ defaultStackBb: 5000, defaultBotDelayMs: -10 });
    expect(s().defaultStackBb).toBe(200);
    expect(s().defaultBotDelayMs).toBe(0);
  });

  it('settings screen changes theme, deck and Play setup defaults', async () => {
    await s().load();
    renderWithApp(<Settings />, '/settings');
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    await waitFor(() => expect(document.documentElement.classList.contains('dark')).toBe(true));
    fireEvent.click(screen.getByLabelText(/Four-colour deck/));
    await waitFor(() => expect(s().fourColour).toBe(true));
    fireEvent.change(screen.getByLabelText(/Starting stack/), { target: { value: '60' } });
    await waitFor(() => expect(s().defaultStackBb).toBe(60));
    const saved = await db().settings.get('settings');
    expect(saved?.preferences).toMatchObject({
      theme: 'dark',
      fourColour: true,
      defaultStackBb: 60,
    });
  });

  it('four-colour deck and dark theme apply everywhere cards and surfaces appear', async () => {
    const { container, rerender } = render(<Card card="Qd" />);
    expect(container.querySelector('[data-card]')!.className).toContain('text-red-600');
    await act(() => s().set({ fourColour: true }));
    rerender(<Card card="Qd" />);
    expect(container.querySelector('[data-card]')!.className).toContain('text-blue-600');
    rerender(<Card card="Jc" />);
    expect(container.querySelector('[data-card]')!.className).toContain('text-green-700');
    // An explicit prop still wins (the deck preview in Settings uses the setting).
    rerender(<Card card="Qd" fourColour={false} />);
    expect(container.querySelector('[data-card]')!.className).toContain('text-red-600');
    await act(() => s().set({ theme: 'dark' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    await act(() => s().set({ theme: 'light' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('animation speed off removes the card flip and dealer delays', async () => {
    const { container, rerender } = render(<Card card="Ah" deal delayMs={100} />);
    const el = () => container.querySelector<HTMLElement>('[data-card]')!;
    expect(el().className).toContain('animate-deal');
    expect(el().style.animationDelay).toBe('100ms');
    await act(() => s().set({ motion: 'fast' }));
    rerender(<Card card="Ah" deal delayMs={100} />);
    expect(el().className).toContain('animate-deal');
    expect(el().style.animationDelay).toBe('');
    await act(() => s().set({ motion: 'off' }));
    rerender(<Card card="Ah" deal delayMs={100} />);
    expect(el().className).not.toContain('animate-deal');
    expect(el().style.animationDelay).toBe('');
    expect(document.documentElement.dataset.motion).toBe('off');
  });

  it('nickname: 1 to 20 characters, trimmed, no control characters', async () => {
    expect(cleanNickname('  Ricky  ')).toBe('Ricky');
    expect(cleanNickname('a\u0000b\tc')).toBe('a b c');
    expect(cleanNickname('x\u202Ey')).toBe('xy');
    expect(cleanNickname('   ')).toBeNull();
    expect(cleanNickname('\u0007')).toBeNull();
    expect(cleanNickname('一二三四五六七八九十一二三四五六七八九十多')).toBe(
      '一二三四五六七八九十一二三四五六七八九十',
    );
    expect([...cleanNickname('😀'.repeat(25))!]).toHaveLength(20);
    renderWithApp(<Settings />, '/settings');
    const field = screen.getByLabelText('Nickname for private rooms');
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(s().nickname).toBe('');
    fireEvent.change(field, { target: { value: '  Lucky   Lin ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(s().nickname).toBe('Lucky Lin'));
  });
});

describe('backup', () => {
  beforeEach(() => {
    localStorage.clear();
    freshGame();
  });

  async function fill() {
    await playHands(3);
    await s().set({ theme: 'dark', nickname: 'Ricky' });
    await db().drillAttempts.put({
      id: 'a1',
      drill: 'outs',
      promptRef: 'outs|x',
      answer: 9,
      correct: true,
      result: 'right',
      msTaken: 900,
      at: '2026-12-10T01:00:00.000Z',
      runId: 'r1',
      mode: 'practice',
    });
    await db().reviewQueue.put({
      id: 'q1',
      drill: 'preflop',
      promptRef: 'q1',
      dueAt: 1,
      streak: 0,
    });
    await db().ranges.put({
      ...STARTER_PACK,
      id: 'mine',
      name: 'Mine',
      source: 'owner',
      updatedAt: 'x',
    });
  }

  it('backup export contains every table and the schema version', async () => {
    await fill();
    const b = await exportBackup(() => '2026-12-21T00:00:00.000Z');
    expect(b.format).toBe('pokermate-backup');
    expect(b.schemaVersion).toBe(SCHEMA_VERSION);
    expect(Object.keys(b.tables).sort()).toEqual([...BACKUP_TABLES].sort());
    expect(b.tables.hands).toHaveLength(3);
    expect(b.tables.sessions).toHaveLength(1);
    expect(b.tables.drillAttempts).toHaveLength(1);
    expect(b.tables.reviewQueue).toHaveLength(1);
    expect(b.tables.ranges).toHaveLength(1);
    expect(b.tables.settings[0]).toMatchObject({
      preferences: { theme: 'dark', nickname: 'Ricky' },
    });
  });

  it('backup import refuses a damaged or wrong-version file with a clear reason, writing nothing', async () => {
    await fill();
    const good = JSON.stringify(await exportBackup());
    const before = JSON.stringify((await exportBackup()).tables);
    const bad = (f: (b: Record<string, unknown>) => void) => {
      const b = JSON.parse(good) as Record<string, unknown>;
      f(b);
      return JSON.stringify(b);
    };
    expect(checkBackup('{not json')).toEqual({ ok: false, reason: 'notJson' });
    expect(checkBackup('{"format":"other"}')).toEqual({ ok: false, reason: 'wrongFormat' });
    expect(checkBackup(bad((b) => (b.schemaVersion = SCHEMA_VERSION + 1)))).toMatchObject({
      ok: false,
      reason: 'newerVersion',
    });
    expect(checkBackup(bad((b) => (b.schemaVersion = 3)))).toMatchObject({
      ok: false,
      reason: 'olderVersion',
    });
    expect(
      checkBackup(bad((b) => delete (b.tables as Record<string, unknown>).hands)),
    ).toMatchObject({ ok: false, reason: 'badTable', detail: 'hands' });
    expect(
      checkBackup(
        bad((b) => {
          const hands = (b.tables as Record<string, Record<string, unknown>[]>).hands!;
          delete hands[1]!.actions;
        }),
      ),
    ).toMatchObject({ ok: false, reason: 'badRow', detail: 'hands 2' });
    expect(checkBackup(good).ok).toBe(true);
    // Nothing was written by any refused check.
    expect(JSON.stringify((await exportBackup()).tables)).toBe(before);

    // The screen shows the reason and leaves the data alone.
    renderWithApp(<Settings />, '/settings');
    const fileInput = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const file = new File([bad((b) => (b.schemaVersion = 99))], 'b.json', {
      type: 'application/json',
    });
    fireEvent.change(fileInput, { target: { files: [file] } });
    expect((await screen.findByRole('alert')).textContent).toContain('newer version');
    expect(JSON.stringify((await exportBackup()).tables)).toBe(before);
  });

  it('backup then reset then import gives identical history, stats, drills and range packs', async () => {
    await fill();
    const backup = await exportBackup();
    const text = JSON.stringify(backup);
    expect(await resetAllData('RESET')).toBe(true);
    for (const t of BACKUP_TABLES) expect(await db().table(t).count()).toBe(0);
    const checked = checkBackup(text);
    if (!checked.ok) throw new Error(checked.reason);
    await importBackup(checked.backup);
    const again = await exportBackup(() => backup.exportedAt);
    expect(again).toEqual(backup);
    await useRangePacks.getState().load();
    expect(useRangePacks.getState().packs.map((p) => p.id)).toContain('mine');
  });

  it('reset all data needs the typed confirmation', async () => {
    await fill();
    expect(await resetAllData('')).toBe(false);
    expect(await resetAllData('reset please')).toBe(false);
    expect(await db().hands.count()).toBe(3);
    renderWithApp(<Settings />, '/settings');
    const button = screen.getByRole('button', { name: 'Reset all data' });
    expect(button.hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('Type RESET to confirm'), {
      target: { value: 'reset' },
    });
    expect(button.hasAttribute('disabled')).toBe(false);
    fireEvent.click(button);
    expect((await screen.findByRole('status')).textContent).toBe('All data deleted.');
    expect(await db().hands.count()).toBe(0);
    expect(s().ageConfirmedAt).toBeNull();
  });
});

describe('first run and About', () => {
  beforeEach(() => {
    localStorage.clear();
    freshGame();
  });

  it('first run: language, then welcome with 18+ confirmation, then nickname, then Home', async () => {
    await s().load();
    renderWithApp(<App />, '/');
    expect(screen.getByText('Step 1 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '繁體中文' }));
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    expect(screen.getByRole('heading', { level: 1, name: '歡迎使用 PokerMate' })).toBeTruthy();
    expect(screen.getByText(/遊戲幣/)).toBeTruthy();
    const next = screen.getByRole('button', { name: '下一步' });
    expect(next.hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByLabelText('我已年滿 18 歲'));
    fireEvent.click(next);
    fireEvent.change(screen.getByLabelText('私人房間暱稱'), { target: { value: 'Ricky' } });
    fireEvent.click(screen.getByRole('button', { name: '儲存並開始' }));
    expect(await screen.findByRole('navigation')).toBeTruthy();
    expect(s().nickname).toBe('Ricky');
    expect(s().ageConfirmedAt).toBeTruthy();
    expect(screen.getByRole('button', { name: '開始 6 人桌' })).toBeTruthy();
  });

  it('the app cannot be used until 18+ is confirmed; the confirmation is remembered', async () => {
    await s().load();
    const { unmount } = renderWithApp(<App />, '/stats');
    expect(screen.queryByRole('navigation')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    // Skipping back and forth never reaches the app without the tick.
    expect(screen.getByRole('button', { name: 'Next' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByLabelText('I am 18 or over'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByRole('navigation')).toBeTruthy();
    unmount();
    resetSettingsStore();
    await s().load();
    renderWithApp(<App />, '/stats');
    expect(screen.getByRole('navigation')).toBeTruthy();
    expect(s()).toMatchObject({ nickname: DEFAULT_PREFERENCES.nickname });
  });

  it('About shows play money only, the 18+ note and the Gambling Help Online link', () => {
    for (const [lng, money, adult] of [
      ['en', 'play-money', '18 or over'],
      ['zh-Hans', '游戏币', '18 岁'],
      ['zh-Hant', '遊戲幣', '18 歲'],
    ] as const) {
      const { unmount } = renderWithApp(<About />, '/settings/about', lng);
      expect(screen.getByTestId('about-play-money').textContent).toContain(money);
      expect(screen.getByTestId('about-adults').textContent).toContain(adult);
      const link = screen.getByRole('link', { name: /Gambling Help Online/ });
      expect(link.getAttribute('href')).toBe(GAMBLING_HELP_URL);
      expect(link.getAttribute('rel')).toContain('noopener');
      unmount();
    }
  });
});
