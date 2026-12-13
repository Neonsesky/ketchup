import { chromium } from '@playwright/test';
import fs from 'node:fs';
const [,, screen, ...rest] = process.argv;
const modes = rest.length ? rest : ['demo','empty'];
const browser = await chromium.launch({ headless: true, executablePath: '/Users/nirsh/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
for (const mode of modes) for (const theme of ['light','dark']) for (const w of [320,390,1280]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w > 900 ? 900 : 800 }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await page.goto(`http://127.0.0.1:5183/ketchup/harness.html?screen=${screen}&theme=${theme}${mode==='demo'?'&demo=1':''}`);
  await page.waitForTimeout(900);
  fs.mkdirSync(`shots/${screen}`, { recursive: true });
  await page.screenshot({ path: `shots/${screen}/${mode}-${theme}-${w}.png`, fullPage: true });
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (ov > 0 || errs.length) console.log(screen, mode, theme, w, 'overflow', ov, errs.slice(0,3));
  await ctx.close();
}
await browser.close();
console.log('done', screen);
