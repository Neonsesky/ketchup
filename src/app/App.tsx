import { useEffect } from 'preact/hooks';
import { ready, settings, store } from 'src/data/store';
import { vault } from 'src/security/instance';
import { LockScreen } from 'src/security/LockScreen';
import { route } from './router';
import { applyTheme } from './theme';
import { TabBar } from './TabBar';
import { ToastHost } from './ToastHost';
import Today from 'src/screens/Today';
import Calendar from 'src/screens/Calendar';
import Insights from 'src/screens/Insights';
import SettingsScreen from 'src/screens/Settings';
import Onboarding from 'src/screens/Onboarding';
import { EggLayer } from 'src/eggs/EggLayer';
import './app.css';

const SCREENS = { today: Today, calendar: Calendar, insights: Insights, settings: SettingsScreen } as const;

export function App() {
  useEffect(() => applyTheme(), []);
  useEffect(() => { window.scrollTo(0, 0); }, [route.value]);

  // PIN set: nothing but the lock screen renders until it is opened.
  if (vault.locked.value && !store.demo) return <LockScreen />;

  // Wait for IndexedDB so a returning user never sees a flash of onboarding.
  if (!ready.value) return <div class="boot" aria-busy="true" />;

  if (!settings.value.onboarded) {
    return (
      <>
        <main class="shell__main shell__main--solo"><Onboarding /></main>
        <ToastHost />
      </>
    );
  }

  const Screen = SCREENS[route.value];
  return (
    <div class="shell">
      <TabBar />
      <main class="shell__main" id="main" key={route.value}>
        <Screen />
      </main>
      <ToastHost />
      <EggLayer />
    </div>
  );
}
