// Choosing the reviewer: what was picked and typed stays when the save fails
// (React resets a form after its action), and goes once it is saved.
import { expect, test } from './page.mjs';
import { PLAN, serve } from './serve.mjs';

test('Reviewing as: a failed save keeps the pick and the name; a second press saves them', async ({ page }) => {
  const s = await serve(PLAN, { profile: 'Mine: schemas' });
  await page.goto(s.url);
  await page.locator('.rv-rs-gear').click();
  const form = page.locator('.rv-rs-who');
  const picked = form.locator('select');
  const name = form.locator('.rv-rs-name');
  await picked.selectOption('');
  await name.fill('sam');
  let refused = 0;
  await page.route('**/graphql', (route) => {
    if (refused || !route.request().postData()?.includes('ChooseReviewer')) return route.fallback();
    refused += 1;
    return route.fulfill({ json: { errors: [{ message: 'Not now', extensions: { code: 'CONFLICT' } }] } });
  });
  await form.getByRole('button', { name: 'Use' }).click();
  await expect(form.locator('.rv-rs-status')).toContainText('Not now');
  await expect(picked).toHaveValue('');
  await expect(name).toBeVisible();
  await expect(name).toHaveValue('sam');
  await form.getByRole('button', { name: 'Use' }).click();
  await expect(picked).toHaveValue('sam');
});
