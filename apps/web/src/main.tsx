import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { BrowserRouter } from 'react-router';
import { isLanguage } from '@pokermate/shared';
import { App } from './App';
import { loadStoredLanguage } from './db/settings';
import { applyLanguage, createI18n } from './i18n';
import './styles.css';

const i18n = createI18n();
if (isLanguage(i18n.language)) document.documentElement.lang = i18n.language;

// The Dexie settings record is the saved choice; switch if it differs from the quick local copy.
void loadStoredLanguage().then((stored) => {
  if (stored && stored !== i18n.language) {
    void i18n.changeLanguage(stored);
    applyLanguage(stored);
  }
});

if (import.meta.env.MODE === 'e2e') {
  void import('./e2eHooks').then((m) => m.installE2eHooks());
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </I18nextProvider>
  </StrictMode>,
);
