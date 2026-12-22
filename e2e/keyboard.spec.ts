import { expect, test, type Locator, type Page } from '@playwright/test';

/** Presses Tab until `target` has focus, so the test fails if it is unreachable by keyboard. */
async function tabTo(page: Page, target: Locator, maxPresses = 60): Promise<void> {
  for (let i = 0; i < maxPresses; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`not reachable with ${String(maxPresses)} Tab presses`);
}

test('playback, scrubbing and event seeking work from the keyboard alone', async ({ page }) => {
  await page.goto('./');
  const missionTime = page.getByLabel('Mission time');
  await expect(missionTime).toContainText(/^T\+0:00\.0 /);

  const play = page.getByRole('button', { name: 'Play' });
  await tabTo(page, play);
  await page.keyboard.press('Space');
  await expect(missionTime).not.toContainText(/^T\+0:00\.0 /, { timeout: 10_000 });
  await page.keyboard.press('Space'); // focus stays on the same button, now labelled Pause
  await expect(play).toBeVisible();

  const scrubber = page.getByRole('slider', { name: 'Playback position' });
  await tabTo(page, scrubber);
  await page.keyboard.press('End');
  await expect(missionTime).toHaveText(/^T\+(\S+) \/ \1$/);
  await page.keyboard.press('Home');
  await expect(missionTime).toContainText(/^T\+0:00\.0 /);

  const apogee = page
    .getByRole('region', { name: 'Events' })
    .getByRole('button', { name: /apogee/i });
  await tabTo(page, apogee);
  await page.keyboard.press('Enter');
  await expect(missionTime).not.toContainText(/^T\+0:00\.0 /);

  // The focused control shows a visible outline.
  const outline = await apogee.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
});
