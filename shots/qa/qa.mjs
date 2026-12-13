// break-ui worst-case run. Headless only. Needs preview on 127.0.0.1:4173.
import { chromium } from '@playwright/test';
import http from 'node:http';
import { createMock } from '../../apps-script/mock-server.mjs';

const BASE = 'http://127.0.0.1:4173/ketchup/';
const OUT = 'shots/qa/';
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addD = (s, n) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
const TODAY = iso(new Date());
const NOW = new Date().toISOString();
const per = (start, end, extra = {}) => ({ id: crypto.randomUUID(), start, end, source: 'manual', note: '', created_at: NOW, updated_at: NOW, deleted: false, ...extra });
const chain = (n, lens, plen = 5, endOffset = 15) => { // n periods ending before today, cycle lengths cycle through `lens`
  const out = []; let s = addD(TODAY, -(endOffset + 3));
  for (let i = 0; i < n; i++) { out.unshift(per(s, addD(s, plen - 1))); s = addD(s, -lens[i % lens.length]); }
  return out;
};
const SET = { onboarded: true };
const log = [];
const report = (c, ok, msg) => { log.push({ c, ok, msg }); console.log(ok ? 'ok  ' : 'FAIL', c, msg || ''); };

const browser = await chromium.launch({ headless: true });

async function newPage(seed, { w = 320, h = 700, offlineCtx = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(BASE + '#/today');
  await page.evaluate(async ({ seed, SET }) => {
    await new Promise((res, rej) => {
      const r = indexedDB.open('ketchup'); r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('kv')) { db.close(); const r2 = indexedDB.open('ketchup', db.version + 1); r2.onupgradeneeded = () => r2.result.createObjectStore('kv'); r2.onsuccess = () => { r2.result.close(); res(); }; return; }
        const tx = db.transaction('kv', 'readwrite'); const st = tx.objectStore('kv');
        st.put(seed.periods ?? [], 'periods'); st.put(seed.days ?? [], 'days');
        st.put({ ...SET, ...(seed.settings ?? {}) }, 'settings');
        tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error);
      };
    });
  }, { seed, SET });
  await page.reload();
  await page.waitForSelector('.shell__main, .onb-stage', { timeout: 8000 });
  return { ctx, page, errs };
}
const overflow = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, bsw: document.body.scrollWidth }));
async function checkOverflow(page, c) {
  const o = await overflow(page);
  report(c + ' no h-overflow', o.sw <= o.iw && o.bsw <= o.iw, JSON.stringify(o));
}
const nav = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const idbPeriods = (page) => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('ketchup'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('periods'); g.onsuccess = () => { r.result.close(); res(g.result); }; }; }));
const idbGet = (page, k) => page.evaluate((k) => new Promise((res) => { const r = indexedDB.open('ketchup'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => { r.result.close(); res(g.result); }; }; }), k);

async function tour(name, seed, { screens = ['today', 'calendar', 'insights'], extra } = {}) {
  const { ctx, page, errs } = await newPage(seed);
  for (const s of screens) {
    const t0 = Date.now();
    await nav(page, '#/' + s);
    await page.waitForTimeout(700);
    const dt = Date.now() - t0;
    await page.screenshot({ path: `${OUT}${name}-${s}.png`, fullPage: true });
    await checkOverflow(page, `${name}/${s}`);
    if (name.startsWith('100')) report(`${name}/${s} render <1500ms`, dt < 1500, dt + 'ms');
  }
  if (extra) await extra(page);
  report(`${name} no page errors`, errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();
}

// 1-4. data shapes
await tour('0-periods', { periods: [] });
await tour('1-period', { periods: [per(addD(TODAY, -12), addD(TODAY, -8))] });
await tour('open-40d', { periods: [...chain(4, [28], 5, 40), per(addD(TODAY, -40), null)] });
await tour('mixed-15-60', { periods: chain(10, [15, 60, 28, 15, 60]) });
// 5. 8 years
const big = chain(100, [27, 29, 31, 28, 30], 5);
await tour('100-periods', { periods: big });

// 6. long note, no spaces
const LONG = 'x'.repeat(2000);
{
  const day = { date: TODAY, flow: 'light', symptoms: ['cramps'], mood: 'meh', note: LONG, updated_at: NOW, deleted: false };
  const { ctx, page, errs } = await newPage({ periods: [per(addD(TODAY, -2), null, { note: LONG })], days: [day] });
  await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + 'longnote-today.png', fullPage: true });
  await checkOverflow(page, 'longnote/today');
  await nav(page, '#/calendar'); await page.waitForTimeout(500);
  await page.screenshot({ path: OUT + 'longnote-calendar.png', fullPage: true });
  await checkOverflow(page, 'longnote/calendar');
  // open edit sheet for the period (list) and the day sheet
  const periodRow = page.locator('.cal-list button, .cal-periods button, [class*="cal-plist"] button').first();
  if (await periodRow.count()) { await periodRow.click(); await page.waitForTimeout(600); await page.screenshot({ path: OUT + 'longnote-editsheet.png' }); await checkOverflow(page, 'longnote/editsheet'); await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
  else report('longnote period row found', false, 'selector');
  await page.locator(`[data-date="${TODAY}"]`).click(); await page.waitForTimeout(600);
  await page.screenshot({ path: OUT + 'longnote-daysheet.png' }); await checkOverflow(page, 'longnote/daysheet');
  await nav(page, '#/insights'); await page.waitForTimeout(500);
  await checkOverflow(page, 'longnote/insights');
  report('longnote no page errors', errs.length === 0, errs.join('|'));
  await ctx.close();
}

// 7. double tap "Ketchup's here" -> must be one period
{
  const { ctx, page } = await newPage({ periods: chain(3, [28]) });
  await page.locator('.hero-btn').dblclick();
  await page.waitForTimeout(900);
  await page.screenshot({ path: OUT + 'dbl-sheet.png' });
  const todayBtn = page.locator('.logopt--main');
  await todayBtn.dblclick({ delay: 10 }).catch(() => {});
  await todayBtn.click({ timeout: 300 }).catch(() => {});
  await page.waitForTimeout(800);
  const ps = (await idbPeriods(page)).filter((p) => !p.deleted);
  report('dbl-tap start creates 1 new period', ps.length === 4, `periods=${ps.length}`);
  await page.screenshot({ path: OUT + 'dbl-after.png' });
  // double-tap It's over
  await page.locator('.hero-btn').dblclick(); await page.waitForTimeout(400);
  await page.locator('.logopt--main').dblclick({ delay: 10 }).catch(() => {}); await page.waitForTimeout(600);
  const ps2 = (await idbPeriods(page)).filter((p) => !p.deleted);
  report('dbl-tap end keeps 4 periods', ps2.length === 4, `periods=${ps2.length}`);
  await ctx.close();
}

// 8. future start
{
  const { ctx, page } = await newPage({ periods: chain(3, [28]) });
  await page.locator('.hero-btn').click(); await page.waitForTimeout(450);
  await page.getByRole('button', { name: /pick a date/i }).click(); await page.waitForTimeout(300);
  const tomorrow = addD(TODAY, 1);
  await page.fill('#log-date', tomorrow);
  await page.waitForTimeout(200);
  const dis = await page.locator('.logsheet__pick .btn').isDisabled();
  report('future date via Today picker blocked', dis, 'button disabled=' + dis);
  await page.screenshot({ path: OUT + 'future-today.png' });
  await ctx.close();
  // calendar: future day sheet
  const c2 = await newPage({ periods: chain(3, [28]) });
  await nav(c2.page, '#/calendar');
  const fut = c2.page.locator(`[data-date="${addD(TODAY, 3)}"]`);
  const visible = await fut.count();
  if (visible) {
    await fut.click(); await c2.page.waitForTimeout(600);
    await c2.page.screenshot({ path: OUT + 'future-calsheet.png' });
    const startBtn = c2.page.getByRole('button', { name: /start here/i });
    const n = await startBtn.count();
    const blocked = n === 0 || (await startBtn.first().isDisabled());
    report('future day in calendar cannot start a period', blocked, `startBtns=${n}`);
    if (!blocked) { await startBtn.first().click(); await c2.page.waitForTimeout(500); const ps = (await idbPeriods(c2.page)).filter(p => !p.deleted && p.start > TODAY); report('no future period saved', ps.length === 0, `future=${ps.length}`); }
  } else report('future day cell present', false, 'not in month view');
  await c2.ctx.close();
}

// 9. sync garbage / wrong key (UI + store)
{
  const { ctx, page, errs } = await newPage({ periods: chain(3, [28]) });
  await nav(page, '#/settings'); await page.waitForTimeout(500);
  const urlIn = page.getByLabel(/sync link/i).first();
  const keyIn = page.getByLabel(/passphrase/i).first();
  await urlIn.fill('not a url at all ¯\\_(ツ)_/¯');
  await keyIn.fill('abc');
  await page.getByRole('button', { name: /connect|save and sync/i }).first().click().catch((e) => report('connect button', false, e.message));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT + 'sync-garbage.png', fullPage: true });
  const txt = await page.locator('body').innerText();
  report('garbage url shows clear error', /does not look like|couldn.t|check|invalid/i.test(txt), txt.match(/.{0,40}(does not look|couldn.t|check|invalid).{0,40}/i)?.[0] ?? 'no error text');
  await checkOverflow(page, 'sync-garbage');
  report('sync garbage no page errors', errs.length === 0, errs.join('|'));
  await ctx.close();
}

// 10. mock server: wrong key, then right key; offline -> log -> online flush
const mock = createMock({ key: 'test-key' });
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST' }); return res.end(); }
  let body = ''; for await (const c of req) body += c;
  let out; try { out = mock.handle(JSON.parse(body)); } catch { out = { ok: false, error: 'bad_request', message: 'bad json' }; }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
}).listen(8787, '127.0.0.1');
await new Promise((r) => setTimeout(r, 200));
const MOCK = 'http://127.0.0.1:8787/';
{
  // wrong key
  const { ctx, page, errs } = await newPage({ periods: chain(3, [28]), settings: { syncUrl: MOCK, syncKey: 'WRONG' } });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: OUT + 'sync-wrongkey-today.png', fullPage: true });
  const t = await page.locator('body').innerText();
  report('wrong key shows unauthorized chip', /check passphrase/i.test(t), t.match(/Sync[^\n]*|Check passphrase/i)?.[0]);
  report('wrong key no page errors', errs.length === 0, errs.join('|'));
  await ctx.close();
}
{
  // offline then online
  const { ctx, page, errs } = await newPage({ periods: chain(3, [28]), settings: { syncUrl: MOCK, syncKey: 'test-key' } });
  await page.waitForTimeout(2500);
  const beforeCount = mock.state?.periods?.size ?? null;
  await ctx.setOffline(true);
  await page.waitForTimeout(300);
  await page.locator('.hero-btn').click(); await page.waitForTimeout(450);
  await page.locator('.logopt--main').click(); await page.waitForTimeout(2500);
  await page.screenshot({ path: OUT + 'offline-logged.png', fullPage: true });
  const outbox = await idbGet(page, 'outbox');
  report('offline log queued in outbox', Array.isArray(outbox) && outbox.length > 0, `outbox=${outbox?.length}`);
  const offTxt = await page.locator('body').innerText();
  report('offline chip shown', /offline/i.test(offTxt), offTxt.match(/Offline[^\n]*/i)?.[0]);
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(4000);
  const outbox2 = await idbGet(page, 'outbox');
  const rows = [...mock.state.periods.values()];
  report('online flush empties outbox', !outbox2 || outbox2.length === 0, `outbox=${outbox2?.length}`);
  report('mock server received the new period', rows.some((r) => r.start === TODAY), `rows=${rows.length}`);
  await page.screenshot({ path: OUT + 'online-flushed.png', fullPage: true });
  report('offline/online no page errors', errs.length === 0, errs.join('|'));
  await ctx.close();
}
server.close();
await browser.close();
const bad = log.filter((l) => !l.ok);
console.log(`\n${log.length - bad.length}/${log.length} ok`);
process.exit(bad.length ? 1 : 0);
