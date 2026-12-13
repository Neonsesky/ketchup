import { signal } from '@preact/signals';

export type Route = 'today' | 'calendar' | 'insights' | 'settings';
export const ROUTES: Route[] = ['today', 'calendar', 'insights', 'settings'];

const parse = (): Route => {
  const h = (typeof location !== 'undefined' ? location.hash : '').replace(/^#\/?/, '').split(/[?/]/)[0] as Route;
  return ROUTES.includes(h) ? h : 'today';
};

export const route = signal<Route>(parse());

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => { route.value = parse(); });
}

/** Navigate to a tab. Uses the hash so Back works and deep links (#/calendar) open the right screen. */
export function go(r: Route) {
  if (location.hash !== `#/${r}`) location.hash = `/${r}`;
  route.value = r;
}
