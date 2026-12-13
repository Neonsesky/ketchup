// usage: node shots/w9/shoot.mjs   (needs vite preview on :5186, headless only)
import { chromium } from '@playwright/test';
const base = 'http://127.0.0.1:5186/ketchup/';
const out = 'shots/w9';
const browser = await chromium.launch({ headless: true });
const hold = async (page, sel, ms = 750) => { const b = await page.locator(sel).first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); };
async function seed(page, s) {
  await page.goto(base);
  await page.evaluate((s) => new Promise((res) => { const o = indexedDB.open('ketchup'); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onsuccess = () => { const tx = o.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(s, 'settings'); tx.oncomplete = () => { o.result.close(); res(); }; }; }), s);
  await page.reload();
}
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: theme });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  // anniversary greeting: pretend it is 19 Dec 2026 (6 months), demo data
  await page.goto(base + '?demo=1'); await page.waitForTimeout(1500);
  await page.evaluate(() => {}); // demo uses real clock; force greeting via a second page below
  await page.screenshot({ path: `${out}/today-${theme}-390.png` });
  await hold(page, '.egg-greeting'); await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/together-${theme}-390.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  await hold(page, '.today__lead .egg-brand', 700); await page.waitForTimeout(550);
  await page.screenshot({ path: `${out}/letter-unfolding-${theme}-390.png` });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/letter-${theme}-390.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  for (let i = 0; i < 7; i++) await page.locator('.today__lead .egg-mark').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/blush-${theme}-390.png`, clip: { x: 0, y: 0, width: 390, height: 300 } });
  await page.waitForTimeout(4500);
  await page.locator('.dial__center').click({ clickCount: 3, delay: 40 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/rain-${theme}-390.png` });
  await ctx.close();
}
// anniversary greeting: fake the clock to 19 Dec 2026
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(2026, 11, 19, 14, 0, 0));
  await page.goto(base + '?demo=1'); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/anniversary-burst-light-390.png` });
  await ctx.close();
}
// calendar (demo): tiny marker at 320 and 390
for (const w of [320, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  await page.goto(base + '?demo=1#/calendar'); await page.waitForTimeout(1500);
  console.log('width', w, 'cal-low markers in view:', await page.locator('.cal-low').count());
  await page.screenshot({ path: `${out}/calendar-${w}.png` });
  await ctx.close();
}
// credits + secrets row (non-demo, with a synced number)
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  await seed(page, { onboarded: true, partnerPhone: '+1 555 010 0199' });
  await page.evaluate(() => { location.hash = '/settings'; }); await page.waitForTimeout(800);
  const v = page.locator('.egg-version'); await v.scrollIntoViewIfNeeded();
  for (let i = 0; i < 5; i++) await v.click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/credits-light-390.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  await v.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/secrets-row-light-390.png` });
  await ctx.close();
}
await browser.close();
