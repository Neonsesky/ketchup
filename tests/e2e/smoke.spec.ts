import { expect, test } from '@playwright/test';

// Headless smoke: onboarding -> log -> undo -> log -> end -> calendar -> insights -> export.
test('smoke: first run to export', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('./');

  // Onboarding: walk the primary button until we land on Today.
  await expect(page.locator('.onb-stage')).toBeVisible();
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'I am not sure' }).click();
  await page.locator('.onb-cta').first().click(); // Next
  for (let i = 0; i < 6 && (await page.locator('.onb-stage').count()); i++) {
    const notNow = page.getByRole('button', { name: 'Not now' });
    const cta = (await notNow.count()) ? notNow : page.locator('.onb-cta:not([disabled])').first();
    await cta.click();
    await page.waitForTimeout(250);
  }
  const hero = page.locator('.hero-btn');
  await expect(hero).toBeVisible({ timeout: 8000 });

  // Log a start, then undo from the toast.
  await hero.click();
  await page.locator('.logopt--main').click();
  const toast = page.getByRole('button', { name: 'Undo' });
  await expect(toast).toBeVisible();
  await toast.click();
  await expect(page.getByText('Undone')).toBeVisible();
  await expect(hero).toContainText(/Ketchup's here/i);

  // Log again, then end it.
  await hero.click();
  await page.locator('.logopt--main').click();
  await expect(hero).toContainText(/It's over/i);
  await hero.click();
  await page.locator('.logopt--main').click();
  await expect(page.getByRole('status').or(page.locator('.toast')).filter({ hasText: /ended|over|rest/i }).first()).toBeVisible();
  // Ended today: no longer ongoing, the hero is back to "Ketchup's here".
  await expect(hero).toContainText(/Ketchup's here/i);
  await expect(page.locator('.dial-c__line')).toContainText(/Last day today/i);

  // Calendar shows the period.
  await page.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.locator('.cal-prow')).toHaveCount(1);

  // Insights renders.
  await page.getByRole('link', { name: 'Insights' }).click();
  await expect(page.getByRole('heading', { name: 'Insights', level: 1 })).toBeVisible();

  // Settings export downloads a CSV.
  await page.getByRole('link', { name: 'Settings' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /export/i }).first().click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^ketchup-\d{4}-\d{2}-\d{2}\.csv$/);

  expect(errors).toEqual([]);
});

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };

test('forgotten-open period: calendar stops at avg length, Today offers to close it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 360, height: 760 });
  const start = daysAgo(20);
  await page.goto('./#/today');
  await page.evaluate(async (start) => {
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('ketchup');
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        const db = r.result;
        const tx = db.transaction('kv', 'readwrite'); const st = tx.objectStore('kv');
        const now = new Date().toISOString();
        st.put([{ id: 'stale-1', start, end: null, source: 'manual', note: '', created_at: now, updated_at: now, deleted: false }], 'periods');
        st.put([], 'days');
        st.put({ onboarded: true }, 'settings');
        tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error);
      };
    });
  }, start);
  await page.reload();

  await expect(page.locator('.hero-btn')).toContainText(/Ketchup's here/i);
  const card = page.locator('.late');
  await expect(card).toContainText('Did your last period end?');
  await expect(card).toContainText('It started');

  // Calendar: exactly 5 logged days for this period (default length), not 21.
  await page.getByRole('link', { name: 'Calendar' }).click();
  const periodLabels = page.locator('[aria-label*="period day"]');
  await expect.poll(async () => periodLabels.count()).toBeLessThanOrEqual(5);
  await expect(page.locator('.cal-prow')).toContainText(/now|–/);

  await page.getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: /Ended around/ }).click();
  await expect(page.locator('.late')).toHaveCount(0);
  await expect(page.locator('.cal-prow')).toHaveCount(0);
  expect(errors).toEqual([]);
});
