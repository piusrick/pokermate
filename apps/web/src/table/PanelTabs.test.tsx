import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { PanelTabs } from './PanelTabs';
import { PHONE_QUERY } from './useCompact';
import { renderWithApp } from '../test-utils';

const panels = [
  { id: 'coach', labelKey: 'table.tabs.coach', node: <p key="c">coach body</p> },
  { id: 'log', labelKey: 'table.tabs.log', node: <p key="l">log body</p> },
];

/** Pretend the screen is a phone held upright (or not a phone at all). */
function screenIs(phone: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: phone && query === PHONE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

describe('panel tabs', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('on a phone shows one panel at a time as tabs, the first open to begin with', () => {
    screenIs(true);
    renderWithApp(<PanelTabs panels={panels} />);
    expect(screen.getByRole('tablist', { name: 'Table panels' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Coach' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('coach body')).toBeTruthy();
    expect(screen.queryByText('log body')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Hand log' }));
    expect(screen.getByRole('tabpanel').textContent).toBe('log body');
    expect(screen.queryByText('coach body')).toBeNull();
  });

  it('on a larger screen shows every panel and no tabs', () => {
    screenIs(false);
    renderWithApp(<PanelTabs panels={panels} />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('coach body')).toBeTruthy();
    expect(screen.getByText('log body')).toBeTruthy();
  });
});
