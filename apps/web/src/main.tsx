import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router';
import { isLanguage } from '@pokermate/shared';
import { App } from './App';
import { loadStoredLanguage, storeLanguage } from './db/settings';
import { applyLanguage, createI18n, loadBundle, switchLanguage } from './i18n';
import { loadLanguage, savedLanguage } from './language';
import { useSettings } from './settings/store';
import { watchSystemTheme } from './settings/theme';
import { registerServiceWorker } from './sw/register';
import './styles.css';

const first = loadLanguage();
const i18n = createI18n(first);
if (isLanguage(i18n.language)) document.documentElement.lang = i18n.language;

if (import.meta.env.MODE === 'e2e') {
  void import('./e2eHooks').then((m) => m.installE2eHooks());
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// Settings decide the theme and whether the first-run screens show, so read them before drawing.
async function start(): Promise<void> {
  // Only the language in use is downloaded; the others load when chosen.
  i18n.addResourceBundle(first, 'common', await loadBundle(first));
  // Every language change writes the local copy at once and the Dexie record a moment later, so
  // the local copy is the newer one (a reload can land before the Dexie write). Dexie is used
  // only when there is no local copy, e.g. after the browser's site storage was partly cleared.
  const stored = await loadStoredLanguage();
  const local = savedLanguage();
  if (local) {
    if (stored !== local) void storeLanguage(local);
  } else if (stored && stored !== i18n.language) {
    await switchLanguage(i18n, stored);
    applyLanguage(stored);
  }
  const settings = useSettings.getState();
  await settings.load();
  if (
    import.meta.env.MODE === 'e2e' &&
    localStorage.getItem('pokermate.e2e.adult') === '1' &&
    !useSettings.getState().ageConfirmedAt
  ) {
    // e2e builds only: browser tests start past the first-run screens (see e2e/fixtures.ts).
    await useSettings.getState().set({ ageConfirmedAt: new Date().toISOString() });
  }
  watchSystemTheme();
  render();
  if (import.meta.env.PROD) registerServiceWorker();
}

function render(): void {
  createRoot(root!).render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </I18nextProvider>
    </StrictMode>,
  );
}

void start();
