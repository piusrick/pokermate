import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Logo } from '../components/Logo';
import { db } from '../db/database';
import { homeMistakes } from '../drills/mistakes';
import { defaultSetup } from '../game/setup';

export function Home() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [canResume, setCanResume] = useState(false);
  const [mistakes, setMistakes] = useState({ preflop: 0, postflop: 0, odds: 0 });

  useEffect(() => {
    let live = true;
    db()
      .current.get('current')
      .then((c) => live && setCanResume(Boolean(c)))
      .catch(() => undefined);
    homeMistakes()
      .then((m) => live && setMistakes(m))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const play8 = async () => {
    // The game (engine, bots and coach) loads on demand, keeping the first screen small.
    const { dealFirstHand } = await import('../game/store');
    await dealFirstHand(defaultSetup(8));
    void navigate('/play/table');
  };

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="animate-rise w-full max-w-xl rounded-3xl bg-panel/90 p-8 text-center shadow-[0_20px_60px_-20px_rgba(15,80,75,0.25)] sm:p-10">
        <div className="mb-5 flex justify-center">
          <Logo />
        </div>
        <p className="sr-only">{t('app.name')}</p>
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          {t('shell.welcome')}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-lg leading-relaxed text-muted">
          {t('shell.subtitle')}
        </p>
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent-strong">
          <span aria-hidden="true">●</span>
          {t('shell.badge')}
        </p>

        <div className="mt-8 flex flex-col items-center gap-3">
          {canResume && (
            <Link
              to="/play/table"
              className="flex min-h-14 w-full items-center justify-center rounded-2xl bg-accent text-lg font-semibold text-white hover:bg-accent-deep"
            >
              {t('home.resume')}
            </Link>
          )}
          <button
            type="button"
            onClick={() => void play8()}
            className={
              'min-h-14 w-full rounded-2xl text-lg font-semibold ' +
              (canResume
                ? 'bg-panel text-ink ring-1 ring-line hover:bg-accent-soft'
                : 'bg-accent text-white hover:bg-accent-deep')
            }
          >
            {t('home.play8')}
          </button>
          <p className="text-sm text-muted">{t('home.playHint')}</p>
          <Link to="/play" className="text-sm font-medium text-accent-strong underline">
            {t('home.choose')}
          </Link>
          <Link
            to="/drills/preflop?mode=quick20"
            className="mt-2 flex min-h-12 w-full items-center justify-center rounded-2xl bg-panel text-lg font-semibold text-ink ring-1 ring-line hover:bg-accent-soft"
          >
            {t('home.quick20')}
          </Link>
          {mistakes.preflop > 0 && (
            <Link
              to="/drills/preflop?mode=mistakes"
              data-testid="home-mistakes"
              className="text-sm font-medium text-accent-strong underline"
            >
              {t('home.mistakes', { count: mistakes.preflop })}
            </Link>
          )}
          {mistakes.postflop > 0 && (
            <Link
              to="/drills/postflop?mode=mistakes"
              data-testid="home-postflop-mistakes"
              className="text-sm font-medium text-accent-strong underline"
            >
              {t('home.postflopMistakes', { count: mistakes.postflop })}
            </Link>
          )}
          {mistakes.odds > 0 && (
            <Link
              to="/drills/odds?mode=mistakes"
              data-testid="home-odds-mistakes"
              className="text-sm font-medium text-accent-strong underline"
            >
              {t('home.oddsMistakes', { count: mistakes.odds })}
            </Link>
          )}
        </div>

        <section className="mt-8 text-left">
          <h2 className="mb-3 text-base font-semibold text-ink">{t('language.choose')}</h2>
          <LanguageSwitcher />
          <p className="mt-3 text-sm text-muted">{t('language.hint')}</p>
        </section>
      </div>
    </div>
  );
}
