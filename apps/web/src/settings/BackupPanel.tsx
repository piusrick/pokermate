import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loadStoredLanguage } from '../db/settings';
import { applyLanguage, switchLanguage } from '../i18n';
import { download } from '../history/filters';
import {
  backupFileName,
  checkBackup,
  exportBackup,
  importBackup,
  resetAllData,
  resetConfirmed,
  RESET_WORD,
  type BackupError,
} from './backup';
import { reloadAllStores } from './reload';
import { input, quiet, section } from './ui';

type Status =
  | { kind: 'exported' }
  | { kind: 'imported' }
  | { kind: 'refused'; reason: BackupError; detail?: string }
  | { kind: 'reset' }
  | null;

/** Settings > Your data: back up, restore and reset. */
export function BackupPanel() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<Status>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const doExport = async () => {
    const backup = await exportBackup();
    download(backupFileName(backup.exportedAt), JSON.stringify(backup), 'application/json');
    setStatus({ kind: 'exported' });
  };

  const doImport = async (file: File) => {
    setBusy(true);
    try {
      const checked = checkBackup(await file.text());
      if (!checked.ok) {
        setStatus({
          kind: 'refused',
          reason: checked.reason,
          ...(checked.detail ? { detail: checked.detail } : {}),
        });
        return;
      }
      await importBackup(checked.backup);
      await reloadAllStores();
      const lang = await loadStoredLanguage();
      if (lang && lang !== i18n.language) {
        await switchLanguage(i18n, lang);
        applyLanguage(lang);
      }
      setStatus({ kind: 'imported' });
    } finally {
      setBusy(false);
    }
  };

  const doReset = async () => {
    setBusy(true);
    try {
      if (await resetAllData(typed)) {
        setTyped('');
        await reloadAllStores();
        setStatus({ kind: 'reset' });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="data-title" className={section}>
      <h2 id="data-title" className="text-lg font-semibold text-ink">
        {t('settings.data.title')}
      </h2>
      <p className="mt-1 text-sm text-muted">{t('settings.data.hint')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={quiet} onClick={() => void doExport()}>
          {t('settings.data.export')}
        </button>
        <label className={`${quiet} inline-flex cursor-pointer items-center`}>
          {t('settings.data.import')}
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void doImport(f);
            }}
          />
        </label>
      </div>
      <p className="mt-1 text-sm text-muted">{t('settings.data.importHint')}</p>

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="font-semibold text-ink">{t('settings.data.resetTitle')}</h3>
        <p className="mt-1 text-sm text-muted">
          {t('settings.data.resetHint', { word: RESET_WORD })}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <label htmlFor="reset-confirm" className="sr-only">
            {t('settings.data.resetLabel', { word: RESET_WORD })}
          </label>
          <input
            id="reset-confirm"
            value={typed}
            autoComplete="off"
            onChange={(e) => setTyped(e.target.value)}
            className={`${input} w-40`}
          />
          <button
            type="button"
            disabled={!resetConfirmed(typed) || busy}
            onClick={() => void doReset()}
            className="min-h-11 rounded-xl bg-red-700 px-4 font-semibold text-panel disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t('settings.data.reset')}
          </button>
        </div>
      </div>

      {status && (
        <p
          role={status.kind === 'refused' ? 'alert' : 'status'}
          className={`mt-3 text-sm ${status.kind === 'refused' ? 'text-red-700' : 'text-emerald-700'}`}
        >
          {status.kind === 'refused'
            ? t(`settings.data.errors.${status.reason}`, { detail: status.detail ?? '' })
            : t(
                status.kind === 'reset'
                  ? 'settings.data.resetDone'
                  : `settings.data.${status.kind}`,
              )}
        </p>
      )}
    </section>
  );
}
