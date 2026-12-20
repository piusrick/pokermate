import { Route, Routes } from 'react-router';
import { Layout } from './app/Layout';
import { ComingSoon } from './screens/ComingSoon';
import { DrillsHub } from './screens/DrillsHub';
import { PreflopDrill } from './screens/PreflopDrill';
import { OddsDrill } from './screens/OddsDrill';
import { RangeEditor } from './screens/RangeEditor';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { PlaySetup } from './screens/PlaySetup';
import { Replayer } from './screens/Replayer';
import { SessionSummary } from './screens/SessionSummary';
import { Stats } from './screens/Stats';
import { TableScreen } from './screens/TableScreen';

/** The app's routes. main.tsx wraps this in a BrowserRouter; tests use a MemoryRouter. */
export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="play" element={<PlaySetup />} />
        <Route path="play/table" element={<TableScreen />} />
        <Route path="play/summary/:id" element={<SessionSummary />} />
        <Route path="rooms" element={<ComingSoon screenKey="nav.rooms" />} />
        <Route path="drills" element={<DrillsHub />} />
        <Route path="drills/preflop" element={<PreflopDrill />} />
        <Route path="drills/odds" element={<OddsDrill />} />
        <Route path="drills/ranges" element={<RangeEditor />} />
        <Route path="history" element={<History />} />
        <Route path="history/:id" element={<Replayer />} />
        <Route path="stats" element={<Stats />} />
        <Route path="settings" element={<ComingSoon screenKey="nav.settings" />} />
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
  );
}
