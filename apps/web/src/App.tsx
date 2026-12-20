import { Route, Routes } from 'react-router';
import { Layout } from './app/Layout';
import { ComingSoon } from './screens/ComingSoon';
import { Home } from './screens/Home';
import { PlaySetup } from './screens/PlaySetup';
import { SessionSummary } from './screens/SessionSummary';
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
        <Route path="drills" element={<ComingSoon screenKey="nav.drills" />} />
        <Route path="history" element={<ComingSoon screenKey="nav.history" />} />
        <Route path="stats" element={<ComingSoon screenKey="nav.stats" />} />
        <Route path="settings" element={<ComingSoon screenKey="nav.settings" />} />
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
  );
}
