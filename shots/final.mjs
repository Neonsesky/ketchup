// Headless final-pass screenshots: every screen x 320/390/1280 x light/dark x demo/empty (+ onboarding).
// Usage: npx vite preview --host 127.0.0.1 --port 5184 --base /ketchup/   (other shell)   then   node shots/final.mjs
import { chromium } from '@playwright/test';
const base = 'http://127.0.0.1:5184/ketchup/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const widths = [[320, 700], [390, 844], [1280, 800]];
const screens = ['today', 'calendar', 'insights', 'settings'];
const seedEmpty = (page) => page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('ketchup');
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => { const db = r.result; const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put({ onboarded: true }, 'settings'); tx.oncomplete = () => { db.close(); res(); }; };
  r.onerror = () => rej(r.error);
}));
for (const theme of ['light', 'dark']) for (const [w, h] of widths) for (const mode of ['demo', 'empty']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  if (mode === 'demo') await page.goto(base + '?demo=1'); else { await page.goto(base); await seedEmpty(page); await page.reload(); }
  await page.waitForTimeout(1500);
  for (const s of screens) {
    await page.evaluate((r) => { location.hash = '/' + r; }, s);
    await page.waitForTimeout(1300);
    if (w >= 900) { // sticky rail is 100dvh: grow the viewport to the page height so the full-page shot matches a tall window
      const full = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: w, height: Math.max(h, full) }); await page.waitForTimeout(200);
    }
    await page.screenshot({ path: `shots/final/${s}-${mode}-${theme}-${w}.png`, fullPage: true });
    if (w >= 900) await page.setViewportSize({ width: w, height: h });
  }
  await ctx.close();
}
for (const theme of ['light', 'dark']) for (const [w, h] of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto(base); await page.waitForTimeout(1500);
  await page.screenshot({ path: `shots/final/onboarding-${theme}-${w}.png` });
  await ctx.close();
}
await browser.close();
