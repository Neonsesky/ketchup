// Seeds a forgotten-open period and shoots Today + Calendar at 320. Preview on 127.0.0.1:5184.
import { chromium } from '@playwright/test';
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const b = await chromium.launch({ channel: 'chrome', headless: true });
const c = await b.newContext({ viewport: { width: 320, height: 700 }, deviceScaleFactor: 2, colorScheme: 'dark', serviceWorkers: 'block' });
const p = await c.newPage();
await p.goto('http://127.0.0.1:5184/ketchup/#/today');
await p.evaluate(async (start) => new Promise((res) => {
  const r = indexedDB.open('ketchup'); r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => { const db = r.result; const tx = db.transaction('kv', 'readwrite'); const st = tx.objectStore('kv'); const n = new Date().toISOString();
    st.put([{ id: 's', start, end: null, source: 'manual', note: '', created_at: n, updated_at: n, deleted: false }], 'periods'); st.put([], 'days'); st.put({ onboarded: true }, 'settings');
    tx.oncomplete = () => { db.close(); res(); }; };
}), ago(12));
await p.reload(); await p.waitForTimeout(1500);
await p.screenshot({ path: 'shots/final/today-stale-dark-320.png', fullPage: true });
await p.evaluate(() => { location.hash = '/calendar'; }); await p.waitForTimeout(1200);
await p.screenshot({ path: 'shots/final/calendar-stale-dark-320.png', fullPage: true });
await b.close();
