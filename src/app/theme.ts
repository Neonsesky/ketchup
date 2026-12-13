import { effect } from '@preact/signals';
import { settings } from 'src/data/store';

const META = { light: '#FBF3E6', dark: '#1D1210' } as const; // mirrors --bg in tokens.css (meta tags cannot read CSS vars)

/** Applies settings.theme to <html data-theme> and keeps the browser-chrome colour in step. */
export function applyTheme(): () => void {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const run = () => {
    const t = settings.value.theme;
    document.documentElement.dataset.theme = t;
    const dark = t === 'dark' || (t === 'auto' && mq.matches);
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
      m.content = dark ? META.dark : META.light;
      m.removeAttribute('media');
    });
  };
  const stop = effect(run);
  mq.addEventListener('change', run);
  return () => { stop(); mq.removeEventListener('change', run); };
}
