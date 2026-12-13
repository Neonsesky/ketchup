import { chromium } from '@playwright/test';
const [,, name = 'today'] = process.argv;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const base = 'http://127.0.0.1:5181/ketchup/';
const widths = [[320, 1500], [390, 1450], [1280, 900]];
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
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
  if (mode === 'demo') await page.goto(base + '?demo=1');
  else { await page.goto(base); await seedEmpty(page); await page.reload(); }
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `shots/${name}/${mode}-${theme}-${w}.png`, fullPage: false });
  await ctx.close();
}

for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto(base + '?demo=1'); await page.waitForTimeout(2200);
  await page.getByRole('button', { name: /Log the start/ }).click(); await page.waitForTimeout(700);
  await page.screenshot({ path: `shots/${name}/sheet-${theme}-390.png` });
  await page.getByRole('button', { name: /^Today/ }).first().click(); await page.waitForTimeout(900);
  await page.screenshot({ path: `shots/${name}/started-${theme}-390.png` });
  await page.getByRole('button', { name: /Log the end/ }).click(); await page.waitForTimeout(700);
  await page.screenshot({ path: `shots/${name}/endsheet-${theme}-390.png` });
  await ctx.close();
}
await browser.close();
