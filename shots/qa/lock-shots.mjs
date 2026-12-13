// Headless lock-screen screenshots (320/390 × light/dark). Usage: node shots/qa/lock-shots.mjs (needs `vite preview` on :4173)
import { chromium } from '@playwright/test';
const base = 'http://127.0.0.1:4173/ketchup/';
const b = await chromium.launch({ headless: true });
for (const w of [320, 390]) for (const scheme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: w, height: 760 }, deviceScaleFactor: 2, colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(base + '#/settings');
  await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('ketchup'); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ onboarded: true }, 'settings'); tx.oncomplete = () => { r.result.close(); res(); }; }; }));
  await page.reload();
  await page.getByRole('switch', { name: 'Lock Ketchup with a PIN' }).click();
  for (const d of '2468') await page.getByRole('button', { name: `Digit ${d}` }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  for (const d of '2468') await page.getByRole('button', { name: `Digit ${d}` }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Digit 2' }).click();
  await page.getByRole('button', { name: 'Digit 4' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `shots/final/lock-${w}-${scheme}.png` });
  await ctx.close();
}
await b.close();
