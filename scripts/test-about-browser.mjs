/** Run against a freshly built Astro preview, using the optional Playwright dev tool. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.ABOUT_TEST_URL || 'http://localhost:4321';
const browser = await chromium.launch({ headless: true });
await mkdir('about-qa', { recursive: true });
try {
  for (const width of [375, 1440]) {
    for (const colorScheme of ['light', 'dark']) {
      for (const reducedMotion of ['reduce', 'no-preference']) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          colorScheme,
          reducedMotion,
        });
        const page = await context.newPage();
        await page.goto(base + '/about/', { waitUntil: 'domcontentloaded' });
        const root = page.locator('[data-about-page]');
        assert.equal(await root.locator('h1').count(), 1);
        assert.equal(await root.locator('h1').isVisible(), true);
        assert.equal(await root.locator('a[href="/register"]').count(), 2);
        assert.equal(await root.locator('a[href="/pricing"]').count(), 3);
        assert.equal(
          await root.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
          true,
          'About content must not overflow horizontally'
        );
        if (reducedMotion === 'reduce') {
          assert.equal(await root.locator('[data-about-pending]').count(), 0);
        }
        await page.screenshot({
          path: `about-qa/about-${width}-${colorScheme}-${reducedMotion}.png`,
          fullPage: true,
          animations: 'disabled',
        });
        await context.close();
      }
    }
  }
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(base + '/about/');
  assert.equal(await page.locator('#about-promise-title').isVisible(), true);
  assert.equal(await page.locator('[data-about-pending]').count(), 0);
  await context.close();
  console.log('PASS: About responsive, theme, reduced-motion and no-JavaScript checks.');
} finally {
  await browser.close();
}
