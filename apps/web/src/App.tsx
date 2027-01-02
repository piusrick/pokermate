import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Layout } from './app/Layout';
import { Home } from './screens/Home';
import { FirstRun } from './screens/FirstRun';
import { NotInRoom } from './rooms/NotInRoom';
import { useSettings } from './settings/store';
import { UpdateNote } from './sw/UpdateNote';

const DrillsHub = lazy(() => import('./screens/DrillsHub').then((m) => ({ default: m.DrillsHub })));
const PreflopDrill = lazy(() =>
  import('./screens/PreflopDrill').then((m) => ({ default: m.PreflopDrill })),
);
const PreflopTable = lazy(() =>
  import('./screens/PreflopTable').then((m) => ({ default: m.PreflopTable })),
);
const PostflopDrill = lazy(() =>
  import('./screens/PostflopDrill').then((m) => ({ default: m.PostflopDrill })),
);
const OddsDrill = lazy(() => import('./screens/OddsDrill').then((m) => ({ default: m.OddsDrill })));
const RangeEditor = lazy(() =>
  import('./screens/RangeEditor').then((m) => ({ default: m.RangeEditor })),
);
const EquityCalculator = lazy(() =>
  import('./screens/EquityCalculator').then((m) => ({ default: m.EquityCalculator })),
);
const SpotAnalyser = lazy(() =>
  import('./screens/SpotAnalyser').then((m) => ({ default: m.SpotAnalyser })),
);
const History = lazy(() => import('./screens/History').then((m) => ({ default: m.History })));
const PlaySetup = lazy(() => import('./screens/PlaySetup').then((m) => ({ default: m.PlaySetup })));
const Replayer = lazy(() => import('./screens/Replayer').then((m) => ({ default: m.Replayer })));
const SessionSummary = lazy(() =>
  import('./screens/SessionSummary').then((m) => ({ default: m.SessionSummary })),
);
const Stats = lazy(() => import('./screens/Stats').then((m) => ({ default: m.Stats })));
const TableScreen = lazy(() =>
  import('./screens/TableScreen').then((m) => ({ default: m.TableScreen })),
);
const Rooms = lazy(() => import('./screens/Rooms').then((m) => ({ default: m.Rooms })));
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })));
const About = lazy(() => import('./screens/About').then((m) => ({ default: m.About })));

/** The app's routes. main.tsx wraps this in a BrowserRouter; tests use a MemoryRouter. */
export function App() {
  const loaded = useSettings((s) => s.loaded);
  const confirmed = useSettings((s) => s.ageConfirmedAt);
  // First run: nothing else is reachable until the player confirms they are 18 or over.
  if (loaded && !confirmed)
    return (
      <>
        <FirstRun />
        <UpdateNote />
      </>
    );
  return (
    <>
      <UpdateNote />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="play" element={<PlaySetup />} />
          <Route path="play/table" element={<TableScreen />} />
          <Route path="play/summary/:id" element={<SessionSummary />} />
          <Route path="rooms" element={<Rooms />} />
          <Route path="rooms/:code" element={<Rooms />} />
          <Route path="drills" element={<DrillsHub />} />
          <Route path="drills/preflop" element={<PreflopDrill />} />
          <Route
            path="drills/preflop-table"
            element={
              <NotInRoom>
                <PreflopTable />
              </NotInRoom>
            }
          />
          <Route path="drills/postflop" element={<PostflopDrill />} />
          <Route path="drills/odds" element={<OddsDrill />} />
          <Route path="drills/ranges" element={<RangeEditor />} />
          <Route
            path="equity"
            element={
              <NotInRoom>
                <EquityCalculator />
              </NotInRoom>
            }
          />
          <Route path="drills/equity" element={<Navigate to="/equity" replace />} />
          <Route
            path="drills/spot"
            element={
              <NotInRoom>
                <SpotAnalyser />
              </NotInRoom>
            }
          />
          <Route path="history" element={<History />} />
          <Route path="history/:id" element={<Replayer />} />
          <Route path="stats" element={<Stats />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/about" element={<About />} />
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </>
  );
}
