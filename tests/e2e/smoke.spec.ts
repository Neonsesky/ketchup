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
    const cta = page.locator('.onb-cta:not([disabled])').first();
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
