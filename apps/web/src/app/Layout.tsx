import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';
import { Logo } from '../components/Logo';

const NAV_ITEMS = [
  { to: '/', key: 'nav.home', icon: '⌂' },
  { to: '/play', key: 'nav.play', icon: '♠' },
  { to: '/rooms', key: 'nav.rooms', icon: '◫' },
  { to: '/drills', key: 'nav.drills', icon: '◎' },
  { to: '/history', key: 'nav.history', icon: '☰' },
  { to: '/stats', key: 'nav.stats', icon: '▥' },
  { to: '/settings', key: 'nav.settings', icon: '⚙' },
] as const;

export function Layout() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-surface via-accent-soft/40 to-mint font-sans text-ink md:flex-row">
      <nav
        aria-label={t('nav.label')}
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-panel/80 p-2 md:w-52 md:flex-col md:border-r md:border-b-0 md:p-3"
      >
        <div className="hidden px-2 pb-4 md:block">
          <Logo />
        </div>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              'flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium whitespace-nowrap transition-colors focus-visible:outline-3 focus-visible:outline-accent ' +
              (isActive ? 'bg-accent-soft text-accent-strong' : 'text-ink hover:bg-accent-soft/60')
            }
          >
            <span aria-hidden="true" className="w-5 text-center">
              {item.icon}
            </span>
            {t(item.key)}
          </NavLink>
        ))}
      </nav>
      <main className="min-w-0 flex-1">
        <Suspense fallback={<p className="p-8 text-center text-muted">{t('table.loading')}</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
