import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import 'src/styles/tokens.css';
import 'src/styles/base.css';
import { App } from 'src/app/App';
import { showToast } from 'src/app/toast';
import { COPY } from 'src/brand';
import { initStore } from 'src/data/store';
import { installPrivacy } from 'src/security/privacy';
import 'src/security/pin.css';

installPrivacy();
initStore();
render(<App />, document.getElementById('app')!);

// A new service worker waits until the user says so: never swap code under someone mid-entry.
const updateSW = registerSW({
  onNeedRefresh() {
    showToast(COPY.toast.updateReady, { duration: Infinity, action: { label: COPY.toast.refresh, run: () => void updateSW(true) } });
  },
});
