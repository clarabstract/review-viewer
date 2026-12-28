// Diagrams in a real browser: what their boxes and badges preview and link
// to, the full-screen viewer on a narrow screen, and a map drawn again when a
// rating is corrected.
import { pageDoc } from '../test/page-fixture.mjs';
import { expect, test } from './page.mjs';
import { PLAN, serve, serveKind } from './serve.mjs';

const phone = (info) => info.project.name === 'phone';
const ready = (page) => expect(page.locator('.pw-pill')).toBeVisible();
const hash = (page) => page.evaluate(() => window.location.hash);
const y = (page) => page.evaluate(() => Math.round(window.scrollY));

test('a box previews its item and links to it; a badge only previews', async ({ page }, info) => {
  test.skip(phone(info), 'a tap there opens the viewer');
  const s = await serve(pageDoc);
  await page.goto(s.url);
  await ready(page);
  const preview = page.locator('[data-preview]');
  const box = page.locator('.diagram a.box', { hasText: 'api' });
  await box.hover();
  await expect(preview).toContainText('api in full');
  await page.mouse.move(2, 2);
  await expect(preview).toBeHidden();
  await page.locator('.diagram a.badge').click();
  await expect(preview).toContainText('Who retries a failed mail?');
  expect(await hash(page)).toBe('');
  await page.keyboard.press('Escape');
  await box.click();
  await expect.poll(() => hash(page)).toBe('#component-api');
});

test('the viewer: the page behind it is still, a box and a badge leave it for what they name, and Back returns', async ({ page }, info) => {
  test.skip(!phone(info), 'for a narrow screen');
  const s = await serveKind('plan');
  await page.goto(s.url);
  await ready(page);
  const diagram = page.locator('.diagram').first();
  const viewer = page.locator('.rv-viewer');
  await diagram.scrollIntoViewIfNeeded();
  const from = await y(page);
  for (const link of ['a.box', 'a.badge']) {
    await diagram.tap();
    const svg = viewer.locator('svg.map');
    const width = (await svg.boundingBox()).width;
    await viewer.getByRole('button', { name: 'Zoom in' }).tap();
    await expect.poll(async () => (await svg.boundingBox()).width).toBeCloseTo(width * 1.25, -1);
    await page.mouse.wheel(0, 3000);
    expect(await y(page)).toBe(from);
    const to = await viewer.locator(link).first().getAttribute('href');
    await viewer.locator(link).first().tap({ position: { x: 5, y: 5 } });
    await expect(viewer).toHaveCount(0);
    expect(await hash(page)).toBe(to);
    await expect(page.locator(to)).toBeInViewport();
    await page.goBack();
    await expect.poll(() => y(page)).toBe(from);
  }
});

test('a corrected rating draws the map again, with no reload', async ({ page }) => {
  const diagram = { kind: 'map', layers: [[{ id: 'requirement:doc', shape: 'build', level: 'normal' }, { id: 'requirement:normal-one', shape: 'build', level: 'normal' }]], conns: [] };
  const s = await serve({ ...PLAN, sections: [{ key: 'map', title: 'Map', blocks: [{ block: 'diagram', diagram }] }, ...PLAN.sections] });
  await page.goto(s.url);
  await ready(page);
  const drawn = () => page.locator('.diagram a.box').first().getAttribute('class');
  const before = await drawn();
  await page.evaluate(() => { window.samePage = true; });
  await page.locator('main .doc-item[data-target="on:doc"] .rv-att-pill').first().click();
  const impact = page.locator('.rv-att-pop select').nth(1);
  const now = await impact.inputValue();
  for (const v of (await impact.locator('option').evaluateAll((all) => all.map((o) => o.value))).filter((x) => x !== now)) {
    if (await drawn() !== before) break;
    await impact.selectOption(v);
    await page.waitForTimeout(500);
  }
  expect(await drawn()).not.toBe(before);
  expect(await page.evaluate(() => window.samePage)).toBe(true);
});

// A graph's arrows are links: a mouse on one previews it, and picks out the arrow and its boxes from the rest.
const GRAPH = {
  kind: 'graph',
  peek: true,
  boxes: ['doc', 'normal-one'].map((id) => ({ id: `requirement:${id}`, shape: 'build' })),
  conns: [{ key: 'there', ref: 'requirement:doc', from: 'requirement:doc', to: 'requirement:normal-one' }, { key: 'back', ref: 'requirement:normal-one', from: 'requirement:normal-one', to: 'requirement:doc' }],
};
const graphPage = async (page) => {
  const s = await serve({ ...PLAN, sections: [{ key: 'map', title: 'Map', blocks: [{ block: 'diagram', diagram: GRAPH }] }, ...PLAN.sections] });
  await page.goto(s.url);
  await ready(page);
};

test('an arrow of a graph previews what it stands for, by mouse and by keyboard, and a click goes there', async ({ page }, info) => {
  test.skip(phone(info), 'a tap there opens the viewer');
  await graphPage(page);
  const [one, other] = [0, 1].map((n) => page.locator('.diagram a.edge-link').nth(n));
  const preview = page.locator('[data-preview]');
  const to = await one.getAttribute('href');
  // a little off the line, and still on the arrow
  const at = await one.locator('.edge-line').evaluate((p) => {
    const { x, y } = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM());
    return { x: x + 4, y };
  });
  await page.mouse.move(at.x, at.y);
  await expect(preview).toBeVisible();
  await expect(one).toHaveClass(/\blit\b/);
  await expect(other).toHaveClass(/\bunlit\b/);
  await expect(page.locator('.diagram a.box.lit')).toHaveCount(2);
  await page.mouse.move(2, 2);
  await expect(preview).toBeHidden();
  await expect(other).not.toHaveClass(/unlit/);
  await page.keyboard.press('Tab');
  for (let i = 0; i < 60 && !await one.evaluate((n) => n === document.activeElement); i++) await page.keyboard.press('Tab');
  await expect(preview).toBeVisible();
  await expect(one).toHaveClass(/\blit\b/);
  await page.keyboard.press('Escape');
  await page.mouse.click(at.x, at.y);
  await expect.poll(() => hash(page)).toBe(to);
});

test('on a narrow screen an arrow of a graph is followed from the viewer', async ({ page }, info) => {
  test.skip(!phone(info), 'for a narrow screen');
  await graphPage(page);
  await page.locator('.diagram').first().tap();
  const arrow = page.locator('.rv-viewer a.edge-link').first();
  const to = await arrow.getAttribute('href');
  const at = await arrow.locator('.edge-line').evaluate((p) => {
    const { x, y } = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM());
    return { x, y };
  });
  await page.touchscreen.tap(at.x, at.y);
  await expect(page.locator('.rv-viewer')).toHaveCount(0);
  expect(await hash(page)).toBe(to);
});
