import { COPY } from 'src/brand';
import { IconCalendar, IconInsights, IconSettings, IconToday } from 'src/ui/icons';
import { EggMark } from 'src/eggs/EggMark';
import { go, route, ROUTES, type Route } from './router';
import './tabbar.css';

const ITEMS: Record<Route, { label: string; Icon: typeof IconToday }> = {
  today: { label: COPY.nav.today, Icon: IconToday },
  calendar: { label: COPY.nav.calendar, Icon: IconCalendar },
  insights: { label: COPY.nav.insights, Icon: IconInsights },
  settings: { label: COPY.nav.settings, Icon: IconSettings },
};

/** Bottom tab bar on phones, side rail at ≥900px. */
export function TabBar() {
  return (
    <nav class="tabbar" aria-label={COPY.a11y.tabBar}>
      <div class="tabbar__brand" aria-hidden="true"><EggMark size={26}><span class="display">Ketchup</span></EggMark></div>
      <ul class="tabbar__list">
        {ROUTES.map((r) => {
          const { label, Icon } = ITEMS[r];
          const on = route.value === r;
          return (
            <li key={r}>
              <a class={`tab${on ? ' tab--on' : ''}`} href={`#/${r}`} aria-current={on ? 'page' : undefined}
                onClick={(e) => { e.preventDefault(); go(r); }}>
                <span class="tab__icon"><Icon size={24} /></span>
                <span class="tab__label">{label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
