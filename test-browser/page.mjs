// The `page` every browser test gets: it runs the development build of the
// bundle, since React says nothing of a page it took over badly in the
// production one, and the test fails on any console error or warning. The
// test's servers close after it.
import { expect, test as base } from '@playwright/test';
import { clientText } from '../scripts/build.mjs';
import { closeAll } from './serve.mjs';

const OPEN = '<script data-review-client>';
let bundle;
export const devBundle = async () => (bundle ??= await clientText({ dev: true }));

export { expect };
export const test = base.extend({
  page: async ({ page }, use) => {
    await devBundle();
    const said = [];
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(`${m.text()} ${m.location()?.url ?? ''}`); });
    page.on('pageerror', (e) => said.push(e.stack ?? String(e)));
    page.said = said; // a test that breaks the connection itself empties it
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback();
      const response = await route.fetch();
      const text = await response.text();
      const from = text.indexOf(OPEN) + OPEN.length;
      return route.fulfill({ response, body: text.slice(0, from) + bundle + text.slice(text.indexOf('</script>', from)) });
    });
    await use(page);
    // the page goes before its server does: a page whose server went says so
    const heard = [...said];
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.close();
    await closeAll();
    expect(heard, 'the console stays empty').toEqual([]);
  },
});

// every fold and every item folded to its head open, those inside copies too as they are drawn
export async function openAll(page) {
  for (let left = 1, i = 0; left && i < 10; i++) {
    left = await page.evaluate(async () => {
      const closed = [...document.querySelectorAll('main details:not([open])')];
      for (const d of closed) d.open = true;
      for (const b of document.querySelectorAll('main .doc-show')) if (b.getClientRects().length) b.click();
      await new Promise((r) => { setTimeout(r, 50); });
      return document.querySelectorAll('main details:not([open])').length;
    });
  }
}

// The progress widget's whole panel, from its pill: through the next item, unless that shows already.
export async function openList(page) {
  const all = page.locator('.pw-all');
  await page.locator('.pw-pill').waitFor(); // with it, the box if it was open before a reload
  if (!(await all.isVisible())) await page.locator('.pw-pill').click();
  await all.click();
}
