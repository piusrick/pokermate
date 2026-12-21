import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cleanNickname, NICKNAME_MAX, useSettings } from './store';
import { input, quiet } from './ui';

/** Nickname for private rooms: 1 to 20 characters, saved when valid. */
export function NicknameField({
  onSaved,
  saveLabel,
}: {
  onSaved?: () => void;
  saveLabel?: string;
}) {
  const { t } = useTranslation();
  const stored = useSettings((s) => s.nickname);
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<'saved' | 'invalid' | null>(null);
  const value = draft ?? stored;

  const save = async () => {
    const clean = cleanNickname(value);
    if (!clean) {
      setStatus('invalid');
      return;
    }
    await useSettings.getState().set({ nickname: clean });
    setDraft(null);
    setStatus('saved');
    onSaved?.();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label htmlFor="nickname" className="font-semibold text-ink">
        {t('settings.nickname')}
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id="nickname"
          value={value}
          maxLength={NICKNAME_MAX * 2}
          autoComplete="nickname"
          aria-describedby="nickname-hint"
          aria-invalid={status === 'invalid'}
          onChange={(e) => {
            setDraft(e.target.value);
            setStatus(null);
          }}
          className={`${input} w-60`}
        />
        <button type="submit" className={quiet}>
          {saveLabel ?? t('settings.save')}
        </button>
      </div>
      <p id="nickname-hint" className="mt-1 text-sm text-muted">
        {t('settings.nicknameHint', { max: NICKNAME_MAX })}
      </p>
      {status === 'invalid' && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {t('settings.nicknameInvalid')}
        </p>
      )}
      {status === 'saved' && (
        <p role="status" className="mt-1 text-sm text-emerald-700">
          {t('settings.saved')}
        </p>
      )}
    </form>
  );
}
