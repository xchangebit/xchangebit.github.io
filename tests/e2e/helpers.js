import { test as base, expect } from '@playwright/test';

// External hosts (fonts, Yoti assets) are blocked so tests are hermetic; their failures are not app errors.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      const url = m.location().url || '';
      if (/Failed to load resource|net::ERR/.test(t) && !url.startsWith('http://127.0.0.1')) return;
      errors.push(`console: ${t} (${url})`);
    });
    page.consoleErrors = errors;
    await use(page);
  }
});
export { expect };

export async function ready(page) {
  await expect(page.locator('body')).toHaveAttribute('data-state', 'ready', { timeout: 15000 });
}
