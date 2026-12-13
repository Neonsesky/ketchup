// Interaction shots + assertions (headless): day sheet, undo toast, empty calendar legend, insights chart, 44px cells.
import { chromium } from '@playwright/test';
const base = 'http://127.0.0.1:5184/ketchup/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 320, height: 700 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(base + '?demo=1#/calendar'); await page.waitForTimeout(1500);
const box = await page.locator('.cal-cell').nth(10).boundingBox();
console.log('cell px at 320:', Math.round(box.width), 'x', Math.round(box.height));
await page.locator('.cal-cell[data-date="2026-12-08"]').click(); await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/final/flow-daysheet-320.png' });
await page.getByRole('button', { name: /Heavy/ }).first().click();
await page.getByRole('button', { name: /^Save/ }).click().catch(() => {}); await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/final/flow-after-save-320.png' });
// empty (fertile off by default): legend must have no fertile entry
const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const p2 = await c2.newPage();
await p2.goto(base); await p2.evaluate(() => new Promise((res) => { const r = indexedDB.open('ketchup'); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ onboarded: true }, 'settings'); tx.oncomplete = res; }; }));
await p2.goto(base + '#/calendar'); await p2.reload(); await p2.waitForTimeout(1200);
console.log('fertile legend/dots when off:', await p2.locator('.cal-sw--fertile, .cal-dot--fertile').count());
await p2.goto(base + '?demo=1#/insights'); await p2.reload(); await p2.waitForTimeout(1800);
await p2.screenshot({ path: 'shots/final/flow-insights-390.png' });
await browser.close();
