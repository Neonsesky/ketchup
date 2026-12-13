// Headless-only screenshot helper: node brand/shoot.mjs <html> <out.png> <width> [dsf]
// Needs puppeteer-core resolvable (NODE_PATH) and Chrome at the default macOS path. Never opens a window.
import puppeteer from 'puppeteer-core';
const [, , file, out, w, dsf] = process.argv;
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const p = await b.newPage();
await p.setViewport({ width: +w, height: 800, deviceScaleFactor: +(dsf || 1) });
await p.goto('file://' + file);
await new Promise((r) => setTimeout(r, 500));
console.log('scrollWidth/innerWidth', await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]));
await p.screenshot({ path: out, fullPage: true });
await b.close();
