import { expect, test, type Page } from '@playwright/test';

// Seed a finished onboarding (and a partner number, as the synced setting would bring) straight into IndexedDB.
async function seed(page: Page, settings: Record<string, unknown>) {
  await page.goto('./');
  await page.evaluate((s) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('ketchup');
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(s, 'settings');
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }), settings);
  await page.reload();
}

const hold = async (page: Page, sel: string, ms = 750) => {
  const box = (await page.locator(sel).first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
};

test('letter: long-press the logo, envelope opens to the letter; no secrets row before a find', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 800 });
  await seed(page, { onboarded: true });
  await expect(page.locator('.hero-btn')).toBeVisible();
  await hold(page, '.today__lead .egg-brand', 300); // too short: nothing
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await hold(page, '.today__lead .egg-brand');
  const dlg = page.getByRole('dialog', { name: 'A little note' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByText('I love you so much.', { exact: true })).toBeVisible();
  await expect(dlg.locator('.letter--p2')).toBeVisible({ timeout: 3000 });
  await expect(dlg.locator('.letter__sign')).toHaveText('— Nirsh');
  await page.keyboard.press('Escape');
  // she found one: the secrets row now exists in Settings
  await page.evaluate(() => { location.hash = '/settings'; });
  await expect(page.getByText('Secrets found: 1/6')).toBeVisible();
  expect(errors).toEqual([]);
});

test('credits: five taps on the version, Text button reads the synced number', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await seed(page, { onboarded: true, partnerPhone: '+1 555 010 0199' });
  await page.evaluate(() => { location.hash = '/settings'; });
  await expect(page.getByText('Secrets found')).toHaveCount(0);
  const ver = page.locator('.egg-version');
  await ver.scrollIntoViewIfNeeded();
  for (let i = 0; i < 4; i++) await ver.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await ver.click();
  const dlg = page.getByRole('dialog', { name: 'Made with love' });
  await expect(dlg.getByText('Made with love by Nirsh, for Shady')).toBeVisible();
  await expect(dlg.getByText(/Together for \d+ days?/)).toBeVisible();
  await expect(dlg.getByRole('link', { name: 'Text Nirsh' })).toHaveAttribute('href', 'sms:+15550100199');
  await expect(dlg.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/15550100199');
});

test('credits: no number set means no Text button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await seed(page, { onboarded: true });
  await page.evaluate(() => { location.hash = '/settings'; });
  const ver = page.locator('.egg-version');
  await ver.scrollIntoViewIfNeeded();
  for (let i = 0; i < 5; i++) await ver.click();
  const dlg = page.getByRole('dialog', { name: 'Made with love' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('link')).toHaveCount(0);
});

test('mascot x7 blushes, dial x3 rains hearts, greeting long-press shows the love clock', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await seed(page, { onboarded: true });
  await expect(page.locator('.hero-btn')).toBeVisible();
  for (let i = 0; i < 7; i++) await page.locator('.today__lead .egg-mark').click();
  await expect(page.getByText('Nirsh loves you so much, my sweetheart 💋')).toBeVisible();
  await expect(page.locator('.egg-mark.is-blushing')).toHaveCount(1);
  await page.locator('.dial__center').click({ clickCount: 3, delay: 40 });
  await expect(page.getByText('Hugs and kisses, my baby')).toBeVisible();
  await expect(page.locator('.fx[data-fx="rain"]')).toBeVisible();
  await hold(page, '.egg-greeting');
  await expect(page.getByRole('dialog', { name: 'Our days' }).getByText(/Together for/)).toBeVisible();
});

test('reduced motion: calm hearts instead of rain, letter skips the unfold', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 800 });
  await seed(page, { onboarded: true });
  await expect(page.locator('.hero-btn')).toBeVisible();
  await page.locator('.dial__center').click({ clickCount: 3, delay: 40 });
  await expect(page.locator('.fx--calm')).toBeVisible();
  await expect(page.locator('.fx-fall')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await hold(page, '.today__lead .egg-brand');
  await expect(page.locator('.letter--p2')).toBeVisible({ timeout: 1000 });
});

test('11:11 wish toast and day-one sweetness', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 14, 11, 10, 50) });
  await page.setViewportSize({ width: 390, height: 800 });
  await seed(page, { onboarded: true });
  await expect(page.locator('.hero-btn')).toBeVisible();
  await page.clock.fastForward(25_000);
  await expect(page.getByText('11:11 — make a wish, my darling. Mine is you.')).toBeVisible();
  await page.locator('.hero-btn').click();
  await page.locator('.logopt--main').click();
  await expect(page.getByText(/I love you so much 🤍/)).toBeVisible();
});
