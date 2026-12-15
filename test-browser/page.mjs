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
