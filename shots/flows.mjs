import { chromium } from '@playwright/test';
import fs from 'node:fs';
const exe = process.argv[2];
const browser = await chromium.launch({ headless: true, executablePath: exe });
const U = 'http://127.0.0.1:5183/ketchup/harness.html';
const out = (n) => `shots/flows/${n}.png`;
fs.mkdirSync('shots/flows', { recursive: true });
const errs = [];
async function mk(w, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: 2, acceptDownloads: true, ...extra });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(String(e)));
  return { ctx, page };
}
// onboarding flow (demo=0 but fresh context => empty indexeddb)
{
  const { ctx, page } = await mk(390);
  await page.goto(U + '?screen=onboarding&theme=light');
  await page.waitForTimeout(600);
  await page.click('text=Get started');
  await page.waitForTimeout(500);
  await page.click('button:has-text("Yesterday")');
  await page.click('button[role=radio]:has-text("6")');
  await page.screenshot({ path: out('onb-step2'), fullPage: true });
  await page.click('text=Next');
  await page.waitForTimeout(500);
  await page.fill('#onb-url', 'nope');
  await page.fill('#onb-key', 'abc');
  await page.click('button:has-text("Connect")');
  await page.waitForTimeout(200);
  await page.screenshot({ path: out('onb-step3-err'), fullPage: true });
  await page.click('text=Later');
  await page.waitForTimeout(600);
  const r = await page.evaluate(async () => {
    const m = await import('/ketchup/src/data/store.ts');
    return { onboarded: m.settings.value.onboarded, len: m.settings.value.typicalPeriodLength, periods: m.periods.value.map(p => [p.start, p.end]) };
  });
  console.log('onboarding result', JSON.stringify(r));
  await ctx.close();
}
// settings sheets
{
  const { ctx, page } = await mk(390);
  await page.goto(U + '?screen=settings&theme=light&demo=1');
  await page.waitForTimeout(700);
  await page.click('text=How to connect');
  await page.waitForTimeout(600);
  await page.screenshot({ path: out('set-how') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  console.log('sheet closed by esc:', await page.locator('[role=dialog]').count() === 0);
  await page.click('text=Erase everything on this device');
  await page.waitForTimeout(500);
  await page.click('button:has-text("Continue")');
  await page.waitForTimeout(300);
  await page.screenshot({ path: out('set-erase2') });
  await page.keyboard.press('Escape');
  // export
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Export as CSV')]);
  const p = await dl.path();
  const csv = fs.readFileSync(p, 'utf8');
  console.log('export file', dl.suggestedFilename(), csv.split('\n').length, 'lines');
  // import
  fs.writeFileSync('/tmp/w2c-in.csv', 'start,end\n2020-01-03,2020-01-07\n2020-02-01,2020-02-05\n');
  await page.setInputFiles('input[type=file]', '/tmp/w2c-in.csv');
  await page.waitForTimeout(400);
  await page.screenshot({ path: out('set-import') });
  await page.click('[role=dialog] button.btn:not(.btn--secondary)');
  await page.waitForTimeout(500);
  console.log('import note:', await page.locator('.set-note').innerText());
  // toggles + stepper
  await page.click('[role=switch][aria-label="Show fertile window"]');
  await page.click('button[aria-label^="More days: Typical cycle"]');
  await page.click('button[role=radio]:has-text("Dark")');
  console.log('theme attr', await page.evaluate(() => document.documentElement.dataset.theme));
  const s = await page.evaluate(async () => { const m = await import('/ketchup/src/data/store.ts'); return m.settings.value; });
  console.log('settings', s.showFertile, s.typicalCycleLength, s.theme);
  await ctx.close();
}
// iOS install
{
  const { ctx, page } = await mk(390, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', isMobile: true, hasTouch: true });
  await page.goto(U + '?screen=settings&theme=light&demo=1');
  await page.waitForTimeout(700);
  const el = page.locator('#g-install').locator('xpath=..');
  await el.scrollIntoViewIfNeeded();
  await el.screenshot({ path: out('set-ios') });
  await page.goto(U + '?screen=settings&theme=dark&demo=1');
  await page.waitForTimeout(700);
  await page.locator('#g-install').locator('xpath=..').screenshot({ path: out('set-ios-dark') });
  await ctx.close();
}
console.log('page errors', errs);
await browser.close();
