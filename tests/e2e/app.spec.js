import AxeBuilder from '@axe-core/playwright';
import { test, expect, ready } from './helpers.js';

const shot = (page, testInfo, name) => page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });

test.describe('entry points and deep links', () => {
  test('index.html loads with map, legend and data summary and no console errors', async ({ page }, testInfo) => {
    await page.goto('/');
    await ready(page);
    await expect(page.locator('#map path[data-id]').first()).toBeAttached();
    await expect(page.locator('#data-summary')).toContainText('law records');
    await expect(page.locator('#legend')).toContainText('Not assessed');
    await shot(page, testInfo, 'home');
    expect(page.consoleErrors).toEqual([]);
  });

  test('age-regulations.html redirects to the shared page preserving query and hash', async ({ page }) => {
    await page.goto('/age-regulations.html?select=Arizona#info-panel');
    await ready(page);
    expect(new URL(page.url()).pathname).toMatch(/\/(index\.html)?$/);
    expect(page.url()).toContain('#info-panel');
    await expect(page.locator('#info-title')).toHaveText('Arizona (US)');
  });

  test('legacy ?select=Arizona shows Arizona details with penalties, sources and evidence state', async ({ page }, testInfo) => {
    await page.goto('/?select=Arizona');
    await ready(page);
    await expect(page.locator('#info-title')).toHaveText('Arizona (US)');
    const law = page.locator('#info-content details.law').first();
    await expect(law).toContainText('HB 2112');
    await expect(law).toContainText('$10,000 per day');
    await expect(law).toContainText(/pending/i);
    await expect(law.locator(':scope > summary')).not.toContainText('Vetoed');
    await expect(law.locator('a[href^="https://www.azleg.gov/"]').first()).toBeAttached();
    await expect(page.locator('#map path[data-id="US-AZ"]')).toHaveClass(/selected/);
    await shot(page, testInfo, 'arizona');
    expect(page.consoleErrors).toEqual([]);
  });

  test('legacy ?select=Georgia is the US state; ?jurisdiction=GE is the country', async ({ page }, testInfo) => {
    await page.goto('/?select=Georgia');
    await ready(page);
    await expect(page.locator('#info-title')).toHaveText('Georgia (US)');
    await page.goto('/?jurisdiction=GE');
    await ready(page);
    await expect(page.locator('#info-title')).toHaveText('Georgia');
    await expect(page.locator('#info-content')).toContainText('does not mean absence of law');
    await expect(page.locator('#map path[data-id="GE"]')).toHaveClass(/selected/);
    await shot(page, testInfo, 'georgia-country');
    await page.goto('/?jurisdiction=US-GA');
    await ready(page);
    await expect(page.locator('#info-title')).toHaveText('Georgia (US)');
    await expect(page.locator('#map path[data-id="US-GA"]')).toHaveClass(/selected/);
  });

  for (const zoom of ['NA', 'EU']) {
    test(`legacy ?zoom=${zoom} zooms the map`, async ({ page }, testInfo) => {
      await page.goto(`/?zoom=${zoom}`);
      await ready(page);
      const transform = await page.locator('#map > g').first().getAttribute('transform');
      expect(transform).toMatch(/scale\((?!1\))/);
      await shot(page, testInfo, `zoom-${zoom}`);
    });
  }

  test('unrecognised deep link is reported, not guessed', async ({ page }) => {
    await page.goto('/?select=Atlantis');
    await ready(page);
    await expect(page.locator('#info-content')).toContainText('"Atlantis" in the link was not recognised');
  });
});

test.describe('interaction', () => {
  for (const [zoom, selection] of [['EU', 'jurisdiction=US-AZ'], ['NA', 'select=Arizona'], ['WORLD', 'jurisdiction=US-AZ&select=Arizona']]) {
    test(`${zoom} preset clears selections and survives reload`, async ({ page }) => {
      await page.goto(`/?${zoom === 'WORLD' ? '' : `zoom=${zoom}`}`);
      await ready(page);
      const transform = () => page.evaluate(() => globalThis.d3.zoomTransform(document.querySelector('#map')).toString());
      const expectedTransform = await transform();

      await page.goto(`/?${selection}&sector=adult_content#map-container`);
      await ready(page);
      await page.locator(`[data-zoom="${zoom}"]`).click();
      const url = new URL(page.url());
      expect(url.searchParams.has('jurisdiction')).toBe(false);
      expect(url.searchParams.has('select')).toBe(false);
      expect(url.searchParams.get('zoom')).toBe(zoom === 'WORLD' ? null : zoom);
      expect(url.searchParams.get('sector')).toBe('adult_content');
      expect(url.hash).toBe('#map-container');
      await expect.poll(transform).toBe(expectedTransform);
      await page.reload();
      await ready(page);
      expect(await transform()).toBe(expectedTransform);
    });
  }

  test('selecting a jurisdiction updates the URL with ?jurisdiction=', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    await page.selectOption('#jurisdiction-select', 'FR');
    await expect(page.locator('#info-title')).toHaveText('France');
    expect(new URL(page.url()).searchParams.get('jurisdiction')).toBe('FR');
    await expect(page.locator('#info-content')).toContainText('View European Union records');
  });

  test('sector filter recolours the map (adult / social / app store)', async ({ page }, testInfo) => {
    await page.goto('/');
    await ready(page);
    const ny = page.locator('#map path[data-id="US-NY"]');
    await page.selectOption('#map-sector', 'adult_content');
    await expect(ny).toHaveAttribute('data-category', /not_assessed|no_law_found/);
    await page.selectOption('#map-sector', 'social_media');
    await expect(ny).not.toHaveAttribute('data-category', /not_assessed|no_law_found/);
    expect(new URL(page.url()).searchParams.get('sector')).toBe('social_media');
    await shot(page, testInfo, 'sector-social');
    await page.selectOption('#map-sector', 'app_store');
    await expect(page.locator('#map path[data-id="US-TX"]')).not.toHaveAttribute('data-category', /not_assessed/);
  });

  test('table filters and row selection open the matching law', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    const total = await page.locator('#results-body tr').count();
    await page.fill('#filters [name="text"]', 'Texas');
    await expect(page.locator('#results-body tr')).not.toHaveCount(total);
    await page.selectOption('#filters [name="sector"]', 'app_store');
    const row = page.locator('#results-body tr').first();
    const lawId = await row.getAttribute('data-law-id');
    await row.locator('button').click();
    await expect(page.locator('#info-title')).toHaveText('Texas (US)');
    await expect(page.locator(`#info-content details[data-law-id="${lawId}"]`)).toHaveAttribute('open', '');
    await expect(page.locator('#info-title')).toBeFocused();
  });

  test('future effective dates filter', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    await page.fill('#filters [name="effectiveFrom"]', '2099-01-01');
    await expect(page.locator('#results-status')).toContainText('0 of');
  });

  test('map path is keyboard operable', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard test runs on desktop');
    await page.goto('/');
    await ready(page);
    const az = page.locator('#map path[data-id="US-AZ"]');
    await az.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#info-title')).toHaveText('Arizona (US)');
    await expect(az).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('fixtures: statuses and failures', () => {
  test('future dates and mixed statuses are rendered from injected data', async ({ page }) => {
    await page.route('**/data/generated/aggregate.json', async (route) => {
      const res = await route.fetch();
      const agg = await res.json();
      const az = agg.regulations['US-AZ'].laws[0];
      az.dates.effective = '2099-01-01';
      const second = structuredClone(az);
      second.id = 'US-AZ-TESTPROPOSAL';
      second.name = 'Injected proposal';
      second.instrument_type = 'proposal';
      second.status = { ...second.status, legislative: 'proposed', enforcement: 'not_commenced' };
      second.dates.effective = null;
      agg.regulations['US-AZ'].laws.push(second);
      await route.fulfill({ response: res, json: agg });
    });
    await page.goto('/?jurisdiction=US-AZ');
    await ready(page);
    const path = page.locator('#map path[data-id="US-AZ"]');
    await expect(path).toHaveAttribute('data-category', 'upcoming');
    await expect(path).toHaveClass(/mixed/);
    await expect(page.locator('#info-content details.law')).toHaveCount(2);
    await expect(page.locator('#info-content')).toContainText('Injected proposal');
  });

  test('aggregate failure shows a visible alert and no regulatory content', async ({ page }, testInfo) => {
    await page.route('**/data/generated/aggregate.json', (route) => route.fulfill({ status: 500, body: 'error' }));
    await page.goto('/?select=Arizona');
    await expect(page.locator('body')).toHaveAttribute('data-state', 'error');
    await expect(page.getByRole('alert').first()).toContainText('could not be loaded');
    await expect(page.locator('#info-content details.law')).toHaveCount(0);
    await shot(page, testInfo, 'fetch-failure');
  });

  test('map data failure keeps the table and details usable', async ({ page }) => {
    await page.route('**/assets/geo/states-10m.json', (route) => route.abort());
    await page.goto('/?select=Arizona');
    await ready(page);
    await expect(page.getByRole('alert').first()).toContainText('Map data could not be loaded');
    await expect(page.locator('#info-title')).toHaveText('Arizona (US)');
    await expect(page.locator('#results-body tr').first()).toBeAttached();
  });
});

test('accessibility: no WCAG 2.x A/AA violations detected by axe (home and Arizona)', async ({ page }, testInfo) => {
  for (const url of ['/', '/?select=Arizona']) {
    await page.goto(url);
    await ready(page);
    await page.evaluate(() => document.querySelectorAll('#info-content details').forEach((d) => { d.open = true; }));
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    await testInfo.attach(`axe-${url}`, { body: JSON.stringify(results.violations, null, 2), contentType: 'application/json' });
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length} (${v.nodes[0]?.target})`)).toEqual([]);
  }
});
