import { useTranslation } from 'react-i18next';
import { useUpdate } from './update';

/** Shown on every screen when a new version has been downloaded. */
export function UpdateNote() {
  const { t } = useTranslation();
  const { needRefresh, reload, set } = useUpdate();
  if (!needRefresh) return null;
  return (
    <div
      role="status"
      data-testid="update-note"
      className="fixed right-4 bottom-4 z-50 flex max-w-sm items-center gap-3 rounded-2xl bg-panel p-4 text-ink shadow-lg ring-1 ring-line"
    >
      <p className="text-sm">{t('update.available')}</p>
      <button
        type="button"
        onClick={reload}
        className="min-h-11 rounded-xl bg-accent px-4 font-semibold text-white hover:bg-accent-deep focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {t('update.reload')}
      </button>
      <button
        type="button"
        onClick={() => set({ needRefresh: false })}
        aria-label={t('update.later')}
        className="min-h-11 rounded-xl px-3 text-muted hover:bg-accent-soft"
      >
        ✕
      </button>
    </div>
  );
}
