// usage: node shots/w6/shoot.mjs <outdir> [widths csv] [themes csv]   (needs vite preview on :5186)
import { chromium } from '@playwright/test';
const out = process.argv[2] || 'shots/w6/after';
const widths = (process.argv[3] || '320,390').split(',').map(Number);
const themes = (process.argv[4] || 'light,dark').split(',');
const base = 'http://127.0.0.1:5186/ketchup/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const theme of themes) for (const w of widths) {
  if (theme === 'dark' && w !== 390) continue;
  const ctx = await browser.newContext({ viewport: { width: w, height: w >= 900 ? 900 : 844 }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(base + '?demo=1'); await page.waitForTimeout(1500);
  for (const s of ['today', 'calendar', 'insights', 'settings']) {
    await page.evaluate((r) => { location.hash = '/' + r; }, s); await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${s}-${theme}-${w}.png`, fullPage: true });
  }
  await ctx.close();
}
await browser.close();
