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

test.describe('in a short window with the dashboard open', () => {
  test.use({ viewport: { width: 800, height: 600 } });

  test('keeps the launch-site readout inside the globe', async ({ page }) => {
    await page.goto('./');
    const globe = page.locator('.drop-zone');
    const readout = page.getByRole('region', { name: 'Position relative to launch site' });
    await expect(readout).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dashboard' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    const [g, r] = await Promise.all([globe.boundingBox(), readout.boundingBox()]);
    if (!g || !r) throw new Error('missing layout');
    expect(r.y).toBeGreaterThanOrEqual(g.y);
    expect(r.y + r.height).toBeLessThanOrEqual(g.y + g.height);

    // It used to cover these two buttons.
    await page.getByRole('button', { name: 'Compare' }).click({ trial: true, timeout: 2_000 });
    await page.getByRole('button', { name: 'Dashboard' }).click({ timeout: 2_000 });
    await expect(page.getByRole('button', { name: 'Dashboard' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});
