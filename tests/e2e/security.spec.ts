import { expect, test, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import type { AddressInfo } from 'node:net';

const SECRET = 'a-very-private-note-xyz';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };

async function seed(page: Page) {
  await page.goto('./#/today');
  await page.evaluate(async ({ start, secret }) => {
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('ketchup');
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        const db = r.result;
        const tx = db.transaction('kv', 'readwrite'); const st = tx.objectStore('kv');
        const now = new Date().toISOString();
        st.put([{ id: 'p-1', start, end: null, source: 'manual', note: secret, created_at: now, updated_at: now, deleted: false }], 'periods');
        st.put([], 'days');
        st.put({ onboarded: true }, 'settings');
        tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error);
      };
    });
  }, { start: daysAgo(2), secret: SECRET });
  await page.reload();
}

const rawDump = (page: Page) => page.evaluate(() => new Promise<string>((res) => {
  const r = indexedDB.open('ketchup');
  r.onsuccess = () => {
    const tx = r.result.transaction('kv'); const out: unknown[] = [];
    const c = tx.objectStore('kv').openCursor();
    c.onsuccess = () => { if (c.result) { out.push([c.result.key, c.result.value]); c.result.continue(); } };
    tx.oncomplete = () => { r.result.close(); res(JSON.stringify(out)); };
  };
}));

const type = async (page: Page, pin: string) => { for (const d of pin) await page.getByRole('button', { name: `Digit ${d}` }).click(); };

test('PIN lock: set → reload → locked → wrong shakes → right unlocks → data intact and encrypted', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 360, height: 760 });
  await seed(page);
  await expect(page.locator('.hero-btn')).toBeVisible();

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'Lock Ketchup with a PIN' }).click();
  await type(page, '2468');
  await page.getByRole('button', { name: 'Continue' }).click();
  await type(page, '2468');
  await expect(page.getByRole('switch', { name: 'Lock Ketchup with a PIN' })).toHaveAttribute('aria-checked', 'true');

  // at rest: ciphertext only
  const dump = await rawDump(page);
  expect(dump).not.toContain(SECRET);
  expect(dump).toContain('"e":1');

  // reload = cold start → locked, no data in the DOM
  await page.reload();
  const lock = page.getByRole('dialog', { name: 'Ketchup is locked' });
  await expect(lock).toBeVisible();
  await expect(page.locator('.hero-btn')).toHaveCount(0);
  await expect(page).toHaveTitle(/^Ketchup$/);

  // wrong PIN: shake + message, stays locked
  await type(page, '0000');
  await expect(page.locator('.pin-dots')).toHaveClass(/is-shake/);
  await expect(page.getByText('Wrong PIN')).toBeVisible();
  await expect(lock).toBeVisible();

  // right PIN: unlocks, period still there
  await type(page, '2468');
  await expect(lock).toHaveCount(0);
  await page.getByRole('link', { name: 'Today' }).click();
  await expect(page.locator('.hero-btn')).toContainText(/It's over/i);

  // ?demo=1 does not walk around the lock
  await page.goto('./?demo=1#/today');
  await expect(page.getByRole('dialog', { name: 'Ketchup is locked' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('privacy cover appears the moment the page is hidden', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await seed(page);
  await expect(page.locator('.hero-btn')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#privacy-cover')).toHaveClass(/is-on/);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#privacy-cover')).not.toHaveClass(/is-on/);
  expect(await page.locator('meta[name=robots]').getAttribute('content')).toBe('noindex,nofollow');
});

test('forgot PIN erases this phone, then restore from the Sheet brings everything back', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  const mod = await import(/* @vite-ignore */ pathToFileURL(resolve('apps-script/mock-server.mjs')).href);
  const KEY = 'ketchup-e2e-key-0123456789abcdef';
  const m = mod.createMock({ key: KEY });
  await new Promise<void>((r) => m.server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(m.server.address() as AddressInfo).port}/`;
  try {
    const t = new Date().toISOString();
    m.handleRaw(JSON.stringify({ key: KEY, action: 'push', ops: [{ kind: 'period', row: { id: 'srv-1', start: daysAgo(2), end: null, source: 'manual', note: '', created_at: t, updated_at: t, deleted: false } }] }));
    expect(m.state.periods.size).toBe(1);

    await seed(page);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('switch', { name: 'Lock Ketchup with a PIN' }).click();
    await type(page, '1357'); await page.getByRole('button', { name: 'Continue' }).click(); await type(page, '1357');
    await expect(page.getByRole('switch', { name: 'Lock Ketchup with a PIN' })).toHaveAttribute('aria-checked', 'true');

    await page.reload();
    await page.getByRole('button', { name: 'Forgot PIN?' }).click();
    await page.getByRole('button', { name: 'Erase and start over' }).click();

    // back at onboarding with nothing left on the device
    await expect(page.locator('.onb-stage')).toBeVisible();
    expect(await rawDump(page)).not.toContain(SECRET);
    await page.getByRole('button', { name: 'Restore from my Sheet' }).click();
    await page.locator('#onb-url').fill(url);
    await page.locator('#onb-key').fill('wrong-wrong-wrong-wrong-wrong');
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(page.getByText("Passphrase doesn't match")).toBeVisible();
    await page.locator('#onb-key').fill(KEY);
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(page.getByText('Connected.')).toBeVisible({ timeout: 10000 });
    await page.getByRole('link', { name: 'Today' }).click();
    await expect(page.locator('.hero-btn')).toContainText(/It's over/i, { timeout: 10000 });
  } finally { m.server.close(); }
});
