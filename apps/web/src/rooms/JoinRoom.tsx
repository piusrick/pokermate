import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isRoomCode, normaliseCode } from '@pokermate/protocol';
import { cleanNickname } from '@pokermate/shared';
import { useSettings } from '../settings/store';
import { input, primary, section } from '../settings/ui';

/** Join box: code, nickname, optional password, the 18+ confirmation and what the server keeps. */
export function JoinRoom({
  initialCode = '',
  onJoin,
}: {
  initialCode?: string;
  onJoin: (code: string, nickname: string, password?: string) => void;
}) {
  const { t } = useTranslation();
  const saved = useSettings((s) => s.nickname);
  const [code, setCode] = useState(initialCode);
  const [nickname, setNickname] = useState(saved);
  const [password, setPassword] = useState('');
  const [adult, setAdult] = useState(false);
  const clean = normaliseCode(code);
  const name = cleanNickname(nickname);
  const ready = isRoomCode(clean) && name !== null && adult;

  return (
    <form
      className={section}
      aria-labelledby="join-title"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onJoin(clean, name, password || undefined);
      }}
    >
      <h2 id="join-title" className="mb-4 text-lg font-semibold text-ink">
        {t('rooms.join.title')}
      </h2>
      <div className="grid grid-cols-1 gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          {t('rooms.join.code')}
          <input
            className={`${input} font-mono text-lg tracking-widest uppercase`}
            value={code}
            maxLength={10}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(e) => setCode(e.target.value)}
          />
          <span className="text-xs font-normal text-muted">{t('rooms.join.codeHint')}</span>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          {t('rooms.join.nickname')}
          <input
            className={input}
            value={nickname}
            maxLength={40}
            autoComplete="nickname"
            onChange={(e) => setNickname(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          {t('rooms.join.password')}
          <input
            type="password"
            className={input}
            value={password}
            maxLength={64}
            autoComplete="off"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <p className="text-sm text-muted">{t('rooms.join.stored')}</p>
        <p className="text-sm text-muted">{t('rooms.rules')}</p>
        <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
          <input
            type="checkbox"
            className="size-5 accent-[var(--color-accent)]"
            checked={adult}
            onChange={(e) => setAdult(e.target.checked)}
          />
          {t('rooms.join.adult')}
        </label>
      </div>
      <button type="submit" className={`${primary} mt-4`} disabled={!ready}>
        {t('rooms.join.submit')}
      </button>
    </form>
  );
}
