import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scan(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  // Guards against scanning a page that has not rendered.
  expect(results.passes.length).toBeGreaterThan(10);
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.map((n) => n.target.join(' ')),
  }));
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByLabel('Mission time')).toBeVisible();
});

test('the viewer with the dashboard open has no WCAG 2.2 AA violations', async ({ page }) => {
  await expect(page.locator('.u-over').first()).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

test('the scenario panel has no WCAG 2.2 AA violations', async ({ page }) => {
  await page.getByRole('button', { name: /simulate/i }).click();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

test('the comparison panel with an overlay has no WCAG 2.2 AA violations', async ({ page }) => {
  await page.getByRole('button', { name: 'Compare' }).click();
  await page.getByRole('button', { name: 'Keep loaded trajectory' }).click();
  await page.getByLabel('Sample').selectOption({ label: 'Glider descent' });
  await expect(page.getByRole('table')).toContainText('Δ');
  expect(await scan(page)).toEqual([]);
});
