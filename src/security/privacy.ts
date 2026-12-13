import { vault } from './instance';

/** Cover everything the instant the page is hidden (the iOS app switcher snapshots the page at that moment), and
 *  start the auto-lock clock. Done with plain DOM calls so it is synchronous: no render latency. */
export function installPrivacy(): () => void {
  const el = document.createElement('div');
  el.id = 'privacy-cover';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  const apply = () => {
    const hidden = document.visibilityState === 'hidden';
    el.classList.toggle('is-on', hidden);
    if (hidden) vault.noteHidden(); else vault.noteVisible();
  };
  const onHide = () => { el.classList.add('is-on'); vault.noteHidden(); };
  document.addEventListener('visibilitychange', apply);
  window.addEventListener('pagehide', onHide);
  return () => { document.removeEventListener('visibilitychange', apply); window.removeEventListener('pagehide', onHide); el.remove(); };
}
