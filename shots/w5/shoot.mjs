import { chromium } from '@playwright/test';
const b = await chromium.launch({ headless: true });
for (const w of [320, 390]) for (const theme of ['light', 'dark']) {
  const ctx = await b.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, colorScheme: theme });
  const pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', (e) => errs.push(String(e)));
  await pg.goto('http://127.0.0.1:5185/ketchup/?demo=1#/today');
  for (const tab of ['today', 'calendar', 'insights']) {
    await pg.evaluate((t) => { location.hash = '/' + t; }, tab);
    await pg.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await pg.waitForTimeout(1500);
    await pg.screenshot({ path: `shots/w5/${tab}-${w}-${theme}.png`, fullPage: true });
  }
  console.log(w, theme, errs);
  await ctx.close();
}
await b.close();
