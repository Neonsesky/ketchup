// Verifies the desktop side rail fills the viewport (1280x1400, 1280x2400) and stays put on scroll. Preview on 127.0.0.1:5184.
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'chrome', headless: true });
for (const h of [1400, 2400]) {
  const c = await b.newContext({ viewport: { width: 1280, height: h }, colorScheme: 'dark' });
  const p = await c.newPage();
  await p.goto('http://127.0.0.1:5184/ketchup/?demo=1#/calendar'); await p.waitForTimeout(1500);
  const rect = () => p.evaluate(() => { const t = document.querySelector('.tabbar').getBoundingClientRect(); return { top: t.top, height: t.height, innerHeight, scrollH: document.documentElement.scrollHeight, scrollY }; });
  console.log(h, await rect());
  await p.screenshot({ path: `shots/final/rail-${h}.png` });
  await p.evaluate(() => scrollTo(0, 99999)); await p.waitForTimeout(300);
  console.log(h, 'scrolled', await rect());
  await p.screenshot({ path: `shots/final/rail-${h}-scrolled.png` });
  await c.close();
}
await b.close();
