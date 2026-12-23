import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { primary, section } from '../settings/ui';
import { useActiveRoom } from './useActiveRoom';

/** Screens that work out equity or give advice: closed while the player is in a private room. */
export function NotInRoom({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const code = useActiveRoom();
  if (!code) return children;
  return (
    <div className="mx-auto max-w-xl p-6">
      <div className={section} data-testid="room-blocked">
        <h1 className="text-xl font-semibold text-ink">{t('rooms.blocked.title')}</h1>
        <p className="mt-2 text-muted">{t('rooms.blocked.body')}</p>
        <Link to={`/rooms/${code}`} className={`${primary} mt-4 inline-flex items-center`}>
          {t('rooms.blocked.back')}
        </Link>
      </div>
    </div>
  );
}
