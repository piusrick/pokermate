import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import licences from '../../../../data/about/licences.json';
import { section } from '../settings/ui';

/** Gambling Help Online, named in docs/SPEC.md (compliance guardrail 6). */
export const GAMBLING_HELP_URL = 'https://www.gamblinghelponline.org.au/';

/** About, under Settings: play money only, 18+, help and licences. */
export function About() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-2xl space-y-5 p-6">
      <Link to="/settings" className="text-sm font-medium text-accent-strong underline">
        {t('about.back')}
      </Link>
      <h1 className="text-2xl font-bold text-ink">{t('about.title')}</h1>
      <section aria-labelledby="practice-title" className={section}>
        <h2 id="practice-title" className="text-lg font-semibold text-ink">
          {t('about.practiceTitle')}
        </h2>
        <p className="mt-2 text-ink" data-testid="about-play-money">
          {t('about.playMoney')}
        </p>
        <p className="mt-2 text-ink" data-testid="about-adults">
          {t('about.adults')}
        </p>
        <p className="mt-2 text-ink">{t('about.noLiveHelp')}</p>
        <p className="mt-2 text-ink">{t('about.privacy')}</p>
      </section>
      <section aria-labelledby="help-title" className={section}>
        <h2 id="help-title" className="text-lg font-semibold text-ink">
          {t('about.helpTitle')}
        </h2>
        <p className="mt-2 text-ink">{t('about.helpBody')}</p>
        <a
          href={GAMBLING_HELP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block font-semibold text-accent-strong underline"
        >
          {t('about.helpLink')}
        </a>
      </section>
      <section aria-labelledby="licences-title" className={section}>
        <h2 id="licences-title" className="text-lg font-semibold text-ink">
          {t('about.licencesTitle')}
        </h2>
        <p className="mt-2 text-sm text-muted">{t('about.licencesBody')}</p>
        <ul className="mt-3 divide-y divide-line">
          {licences.packages.map((p) => (
            <li key={p.name} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <a
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-ink underline"
              >
                {p.name} {p.version}
              </a>
              <span className="text-muted">{p.licence}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
