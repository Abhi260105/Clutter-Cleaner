import { Route, Routes } from 'react-router-dom';
import AppLayout from './layouts/AppLayout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Scanner from './pages/Scanner.jsx';
import FeaturePage from './pages/FeaturePage.jsx';
import ModulePlaceholder from './pages/ModulePlaceholder.jsx';
import Quarantine from './pages/Quarantine.jsx';
import Analytics from './pages/Analytics.jsx';
import AIPage from './pages/AIPage.jsx';
import History from './pages/History.jsx';
import SettingsPage from './pages/Settings.jsx';
import { ALL_ITEMS } from './navigation.js';

// Only these routes have feature-discovery APIs in the current backend.
const FEATURE_PATHS = new Set(['/duplicates', '/large-files', '/downloads', '/similar', '/cleanup']);
const IMPLEMENTED_PATHS = new Set(['/analytics', '/ai']);
const FEATURE_ITEMS = ALL_ITEMS.filter((item) => FEATURE_PATHS.has(item.path));
const OTHER_ITEMS = ALL_ITEMS.filter(
  (item) => item.path !== '/' && item.path !== '/scanner' && !FEATURE_PATHS.has(item.path) && !IMPLEMENTED_PATHS.has(item.path)
);

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="scanner" element={<Scanner />} />
        <Route path="quarantine" element={<Quarantine />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="ai" element={<AIPage />} />
        <Route path="history" element={<History />} />
        <Route path="settings" element={<SettingsPage />} />
        {FEATURE_ITEMS.map((item) => (
          <Route
            key={item.path}
            path={item.path}
            element={<FeaturePage featurePath={item.path} />}
          />
        ))}
        {OTHER_ITEMS.map((item) => (
          <Route key={item.path} path={item.path} element={<ModulePlaceholder />} />
        ))}
        <Route path="*" element={<ModulePlaceholder />} />
      </Route>
    </Routes>
  );
}
