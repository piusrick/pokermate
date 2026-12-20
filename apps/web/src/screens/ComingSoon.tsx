import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function ComingSoon({ screenKey }: { screenKey: string }) {
  const { t } = useTranslation();
  const screen = t(screenKey);
  return (
    <div className="mx-auto max-w-xl p-8 text-center">
      <h1 className="text-2xl font-bold text-ink">{screen}</h1>
      <p className="mt-2 inline-block rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent-strong">
        {t('comingSoon.title')}
      </p>
      <p className="mt-4 text-muted">{t('comingSoon.body', { screen })}</p>
      <Link
        to="/play"
        className="mt-6 inline-block rounded-xl bg-accent px-5 py-3 font-semibold text-white"
      >
        {t('nav.play')}
      </Link>
    </div>
  );
}
