import { applyToDocument, useSettings } from './store';

/** Follow the system's light or dark choice while the theme is "system". */
export function watchSystemTheme(): void {
  const mq = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  mq?.addEventListener('change', () => {
    const { theme, motion } = useSettings.getState();
    if (theme === 'system') applyToDocument({ theme, motion });
  });
}
