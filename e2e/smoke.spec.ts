import { expect, test } from '@playwright/test';

test('loads the default sample and plays it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('./');
  await expect(page.locator('.cesium-widget canvas')).toBeVisible();
  const missionTime = page.getByLabel('Mission time');
  await expect(missionTime).toContainText(/^T\+0:00\.0 /);

  // Load a different sample explicitly, then play it.
  await page.getByLabel('Sample').selectOption({ label: 'Glider descent' });
  await expect(page.locator('.trajectory-summary')).toContainText(/glider/i);
  const before = await missionTime.innerText();

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(missionTime).not.toHaveText(before, { timeout: 10_000 });
  await page.getByRole('button', { name: 'Pause' }).click();

  expect(errors).toEqual([]);
});
