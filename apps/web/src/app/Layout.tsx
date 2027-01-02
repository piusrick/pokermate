import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';
import { Logo } from '../components/Logo';
import { EquityPopup } from './EquityPopup';

const NAV_ITEMS = [
  { to: '/', key: 'nav.home', icon: '⌂' },
  { to: '/play', key: 'nav.play', icon: '♠' },
  { to: '/rooms', key: 'nav.rooms', icon: '◫' },
  { to: '/drills', key: 'nav.drills', icon: '◎' },
  { to: '/equity', key: 'nav.equity', shortKey: 'nav.equityShort', icon: '%' },
  { to: '/history', key: 'nav.history', icon: '☰' },
  { to: '/stats', key: 'nav.stats', icon: '▥' },
  { to: '/settings', key: 'nav.settings', icon: '⚙' },
] as const;

export function Layout() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-surface via-accent-soft/40 to-mint font-sans text-ink md:flex-row short:flex-row">
      <nav
        aria-label={t('nav.label')}
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-panel/80 p-2 md:w-52 md:flex-col md:border-r md:border-b-0 md:p-3 phone:fixed phone:inset-x-0 phone:bottom-0 phone:z-30 phone:gap-0 phone:border-t phone:border-b-0 phone:bg-panel/95 phone:p-1 phone:pb-[max(0.25rem,env(safe-area-inset-bottom))] phone:backdrop-blur short:sticky short:top-0 short:h-dvh short:w-16 short:flex-col short:border-t-0 short:border-r short:pb-1 short:pl-[max(0.25rem,env(safe-area-inset-left))]"
      >
        <div className="hidden px-2 pb-4 md:block short:hidden">
          <Logo />
        </div>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              'flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium whitespace-nowrap transition-colors focus-visible:outline-3 focus-visible:outline-accent phone:min-w-0 phone:flex-1 phone:flex-col phone:justify-center phone:gap-0 phone:px-0.5 phone:py-1 phone:text-[10px] phone:leading-tight short:flex-none ' +
              (isActive ? 'bg-accent-soft text-accent-strong' : 'text-ink hover:bg-accent-soft/60')
            }
          >
            <span aria-hidden="true" className="w-5 text-center phone:text-lg">
              {item.icon}
            </span>
            {'shortKey' in item ? (
              <>
                <span className="phone:hidden">{t(item.key)}</span>
                <span className="hidden phone:inline">{t(item.shortKey)}</span>
              </>
            ) : (
              t(item.key)
            )}
          </NavLink>
        ))}
      </nav>
      <main className="relative min-w-0 flex-1 phone:pb-[calc(4.5rem+env(safe-area-inset-bottom))] short:pb-0">
        <EquityPopup />
        <Suspense fallback={<p className="p-8 text-center text-muted">{t('table.loading')}</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
