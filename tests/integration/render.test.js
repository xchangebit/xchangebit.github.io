import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../helpers/dom-env.js';
import { aggregate, makeLaw, clone } from '../helpers/fixtures.js';

let el, externalLink, renderLaw, renderJurisdiction, displayName, renderProducts, renderTable, populateFilterOptions, readFilters, loadAll, lawRows;
const agg = aggregate();
const jur = (id) => agg.jurisdictions.find((j) => j.id === id);

before(async () => {
  installDom();
  ({ el, externalLink } = await import('../../assets/js/dom.js'));
  ({ renderLaw, renderJurisdiction, displayName } = await import('../../assets/js/regulations.js'));
  ({ renderProducts } = await import('../../assets/js/products.js'));
  ({ renderTable, populateFilterOptions, readFilters } = await import('../../assets/js/filters.js'));
  ({ loadAll } = await import('../../assets/js/data.js'));
  ({ lawRows } = await import('../../assets/js/model.js'));
});

test('Arizona: enacted law with penalties, sources and evidence rendered; removed legacy claims shown as removed', () => {
  const c = document.createElement('div');
  renderJurisdiction(c, { aggregate: agg, jurisdiction: jur('US-AZ'), today: '2026-12-11' });
  const text = c.textContent;
  assert.match(text, /Arizona HB 2112/);
  assert.match(text, /\$10,000 per day/);
  assert.match(text, /up to \$250,000/);
  assert.match(text, /Pending/i);
  assert.ok(!/Vetoed/.test(c.querySelector('summary').textContent), 'status badge must not say vetoed');
  const removed = c.querySelector('details.removed');
  assert.ok(removed && /IAL/.test(removed.textContent), 'IAL2 shown only as removed claim');
  assert.ok(c.querySelector('a[href^="https://www.azleg.gov/"]'), 'source citation link');
});

test('multiple laws per jurisdiction are rendered separately', () => {
  const multi = Object.entries(agg.regulations).find(([, d]) => d.laws.length > 1);
  assert.ok(multi, 'dataset contains a multi-law jurisdiction');
  const c = document.createElement('div');
  renderJurisdiction(c, { aggregate: agg, jurisdiction: jur(multi[0]) });
  assert.equal(c.querySelectorAll('details.law').length, multi[1].laws.length);
  assert.match(c.querySelector('.law-count').textContent, new RegExp(`${multi[1].laws.length} law`));
});

test('both Georgias render distinctly; unassessed country says absence of data is not absence of law', () => {
  assert.equal(displayName(jur('US-GA')), 'Georgia (US)');
  assert.equal(displayName(jur('GE')), 'Georgia');
  const c = document.createElement('div');
  renderJurisdiction(c, { aggregate: agg, jurisdiction: jur('GE') });
  assert.match(c.textContent, /not been assessed/);
  assert.match(c.textContent, /does not mean absence of law/);
  const s = document.createElement('div');
  renderJurisdiction(s, { aggregate: agg, jurisdiction: jur('US-GA') });
  assert.ok(s.querySelector('details.law'));
});

test('partial injunction shows provision scope and does not claim whole-law injunction', () => {
  const law = agg.regulations['US-TX'].laws.find((l) => l.status.enforcement === 'partly_enjoined');
  const node = renderLaw(law, agg.sources, { open: true });
  assert.match(node.textContent, /partly enjoined/i);
  assert.match(node.textContent, /specific provisions/i);
  assert.ok(!/whole law enjoined/i.test(node.textContent));
});

test('EU member shows a link to EU-level records', () => {
  const c = document.createElement('div');
  let selected = null;
  renderJurisdiction(c, { aggregate: agg, jurisdiction: jur('FR'), parents: [jur('EU')], onSelect: (id) => { selected = id; } });
  const btn = [...c.querySelectorAll('button')].find((b) => /European Union/.test(b.textContent));
  assert.ok(btn);
  btn.click();
  assert.equal(selected, 'EU');
});

test('null handling: unknown penalties/regulators/dates are explicit, not blank or "none"', () => {
  const law = makeLaw({ minimum_age: null, dates: { enacted: null, effective: null, claim_ids: [], provisions: [] } });
  const node = renderLaw(law, agg.sources, { open: true });
  assert.match(node.textContent, /Penalties unknown/);
  assert.match(node.textContent, /Not recorded/);
  assert.ok(!/No penalties/.test(node.textContent));
});

test('table displays provision commencement dates without treating them as the law effective date', () => {
  document.body.innerHTML = '<table><tbody id="b"></tbody></table><p id="s"></p>';
  const rows = lawRows(agg, '2026-12-11');
  renderTable(document.getElementById('b'), document.getElementById('s'), rows, {}, () => {});
  const row = document.querySelector('tr[data-law-id="AU-ARM-CODES"]');
  assert.ok(row);
  const dates = row.cells[4].textContent;
  assert.match(dates, /Law: Unknown/);
  assert.match(dates, /First tranche of codes: 2025-12-27/);
  assert.match(dates, /Second tranche of codes: 2026-03-09/);
});

test('prohibited methods cite their claims and chained source replacements retain the original citation', () => {
  const law = makeLaw({
    methods: { accepted: [], prohibited: ['Test prohibited method'], claim_ids: ['ZZ-TEST.c1'] }
  });
  const sources = clone(agg.sources);
  sources.S001 = { id: 'S001', url: 'https://sources.example/original', label: 'Original source', authority: 'court', replaced_by: 'S002' };
  sources.S002 = { id: 'S002', url: 'https://sources.example/intermediate', label: 'Intermediate source', authority: 'court', replaced_by: 'S003' };
  sources.S003 = { id: 'S003', url: 'https://sources.example/replacement', label: 'Replacement source', authority: 'court' };
  const node = renderLaw(law, sources, { open: true });
  assert.match(node.textContent, /Prohibited \/ insufficient: Test prohibited method/);
  assert.match(node.textContent, /S001 \(replaced by S003\)/);
  assert.equal(node.querySelector('a[href="https://sources.example/replacement"]').textContent, 'S001');
  assert.ok(!node.querySelector('a[href="https://sources.example/original"]'));

  sources.S003.replaced_by = 'S001';
  const cyclic = renderLaw(law, sources, { open: true });
  assert.match(cyclic.textContent, /replacement unavailable: replacement cycle/);
  assert.doesNotMatch(cyclic.textContent, /replaced by S003/);
  assert.ok(!cyclic.querySelector('a[href="https://sources.example/original"]'));
});

test('untrusted text is rendered as text, never HTML; non-http links are dropped', () => {
  const payload = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';
  const law = makeLaw({ name: payload });
  law.claims[0].text = payload;
  const sources = clone(agg.sources);
  sources.S001 = { ...sources.S001, url: 'javascript:alert(1)', label: payload };
  const node = renderLaw(law, sources, { open: true });
  document.body.append(node);
  assert.equal(node.querySelector('img'), null);
  assert.equal(node.querySelector('script'), null);
  assert.ok(node.textContent.includes('<script>'));
  assert.equal(node.querySelector('a[href^="javascript"]'), null);
  assert.equal(window.__pwned, undefined);
  assert.equal(externalLink('javascript:alert(1)', 'x').nodeType, 3);
  assert.equal(el('a', { href: 'javascript:alert(1)' }).getAttribute('href'), null);
  node.remove();
});

test('products are separated from legal methods and shown as pending, with legacy "no suggestions" text', () => {
  const c = document.createElement('div');
  renderProducts(c, agg.products, jur('US-AZ'), 'Arizona');
  assert.match(c.textContent, /Pending review/);
  assert.ok(c.querySelector('.commercial-disclaimer'));
  for (const li of c.querySelectorAll('li[data-classification]')) assert.equal(li.dataset.classification, 'pending');
  const aq = document.createElement('div');
  renderProducts(aq, agg.products, jur('AQ'), 'Antarctica');
  assert.match(aq.textContent, /No suggested solutions for Antarctica\./);
  const missing = document.createElement('div');
  renderProducts(missing, null, jur('AQ'), 'Antarctica');
  assert.match(missing.textContent, /unavailable/);
});

test('table filters by sector and text; row button selects jurisdiction and law', () => {
  document.body.innerHTML = `<form id="f"><input name="text"><select name="sector"><option value="all">All</option></select>
    <select name="category"><option value="all">All</option></select><select name="minAge"><option value="">Any</option></select>
    <input name="effectiveFrom"><input name="effectiveTo"><input name="method"></form><table><tbody id="b"></tbody></table><p id="s"></p>`;
  const form = document.getElementById('f');
  const rows = lawRows(agg, '2026-12-11');
  populateFilterOptions(form, rows);
  form.elements.sector.value = 'adult_content';
  form.elements.text.value = 'Arizona';
  let picked;
  const shown = renderTable(document.getElementById('b'), document.getElementById('s'), rows, readFilters(form), (j, l) => { picked = [j, l]; });
  assert.ok(shown.length >= 1);
  assert.match(document.getElementById('s').textContent, new RegExp(`${shown.length} of ${rows.length}`));
  document.querySelector('#b button').click();
  assert.equal(picked[0], 'US-AZ');
  assert.match(picked[1], /^US-AZ-/);
});

test('loadAll reports failures per resource instead of throwing', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('aggregate')) return { ok: false, status: 500, json: async () => ({}) };
    if (url.includes('states')) throw new Error('offline');
    return { ok: true, status: 200, json: async () => ({ ok: 1 }) };
  };
  const r = await loadAll(fetchImpl);
  assert.equal(r.aggregate, null);
  assert.match(r.errors.aggregate, /HTTP 500/);
  assert.match(r.errors.us, /Network error.*offline/);
  assert.deepEqual(r.world, { ok: 1 });
  assert.equal(r.errors.world, null);
  const bad = await loadAll(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad'); } }));
  assert.match(bad.errors.aggregate, /Invalid JSON/);
});

test('North Carolina PAVE Act renders scope, threshold, age, methods, remedies and research-draft provenance', () => {
  const c = document.createElement('div');
  renderJurisdiction(c, { aggregate: agg, jurisdiction: jur('US-NC'), today: '2026-12-11' });
  const text = c.textContent;
  assert.match(text, /Pornography Age Verification Enforcement Act \(PAVE Act\)/);
  assert.match(text, /66-500 to 66-501/);
  assert.match(text, /publishes or distributes material harmful to minors/);
  assert.match(text, /33\.3%/);
  assert.match(text, /Retaining identifying information/);
  assert.match(text, /agent research draft \(not retrieved\)/);
  assert.ok(!/Verified/.test(c.querySelector('summary').textContent));
});
