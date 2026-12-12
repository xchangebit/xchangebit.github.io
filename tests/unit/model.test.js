import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  lawCategory, jurisdictionSummary, formatPenaltyAmount, penaltySummary, indexJurisdictions, jurisdictionForFeature,
  resolveUrlState, productSuggestions, parentRegimes, lawRows, filterRows, safeUrl, label, ENFORCEMENT_LABELS
} from '../../assets/js/model.js';
import { aggregate, makeLaw } from '../helpers/fixtures.js';

const agg = aggregate();
const J = agg.jurisdictions;
const byId = new Map(J.map((j) => [j.id, j]));

test('both Georgias exist as distinct jurisdictions', () => {
  assert.equal(byId.get('GE').type, 'country');
  assert.equal(byId.get('US-GA').type, 'subdivision');
  assert.equal(byId.get('US-GA').parent, 'US');
  assert.notEqual(byId.get('GE').topology?.object, byId.get('US-GA').topology?.object);
});

test('legacy ?select=Georgia resolves to the US state (legacy behaviour)', () => {
  assert.equal(resolveUrlState('?select=Georgia', J).jurisdictionId, 'US-GA');
});

test('new ?jurisdiction= deep links resolve both Georgias, case-insensitively', () => {
  assert.equal(resolveUrlState('?jurisdiction=GE', J).jurisdictionId, 'GE');
  assert.equal(resolveUrlState('?jurisdiction=US-GA', J).jurisdictionId, 'US-GA');
  assert.equal(resolveUrlState('?jurisdiction=us-ga', J).jurisdictionId, 'US-GA');
});

test('legacy ?zoom applies only without a selection; unknown values are reported, not guessed', () => {
  assert.deepEqual(resolveUrlState('?zoom=NA', J), { jurisdictionId: null, zoom: 'NA', unresolved: null });
  assert.equal(resolveUrlState('?zoom=eu', J).zoom, 'EU');
  assert.equal(resolveUrlState('?select=Arizona&zoom=EU', J).zoom, null);
  assert.equal(resolveUrlState('?select=Arizona', J).jurisdictionId, 'US-AZ');
  assert.equal(resolveUrlState('?select=Atlantis', J).unresolved, 'Atlantis');
  assert.equal(resolveUrlState('?jurisdiction=XX-NOPE', J).unresolved, 'XX-NOPE');
  assert.equal(resolveUrlState('?select=France', J).jurisdictionId, 'FR');
});

test('legacy misspelling Antartica still resolves for old links', () => {
  assert.equal(resolveUrlState('?select=Antartica', J).jurisdictionId, 'AQ');
  assert.equal(byId.get('AQ').name, 'Antarctica');
});

test('lawCategory: statuses, future dates and inactive bills', () => {
  const today = '2026-12-11';
  assert.equal(lawCategory(makeLaw(), today), 'in_force');
  assert.equal(lawCategory(makeLaw({ dates: { enacted: null, effective: '2027-01-25', claim_ids: [], provisions: [] } }), today), 'upcoming');
  assert.equal(lawCategory(makeLaw({ status: { legislative: 'enacted', enforcement: 'not_commenced', claim_ids: [], note: null } }), today), 'upcoming');
  assert.equal(lawCategory(makeLaw({ status: { legislative: 'enacted', enforcement: 'partly_enjoined', claim_ids: [], note: null } }), today), 'restricted');
  assert.equal(lawCategory(makeLaw({ status: { legislative: 'vetoed', enforcement: 'unknown', claim_ids: [], note: null } }), today), 'inactive');
  assert.equal(lawCategory(makeLaw({ instrument_type: 'proposal', status: { legislative: 'proposed', enforcement: 'not_commenced', claim_ids: [], note: null } }), today), 'proposed');
  assert.equal(lawCategory(makeLaw({ instrument_type: 'guidance' }), today), 'proposed');
  assert.equal(lawCategory(agg.regulations.EU.laws.find((l) => l.id === 'EU-DSA-ART28-GUIDELINES'), today), 'proposed');
  assert.equal(lawCategory(makeLaw({ status: { legislative: null, enforcement: 'unknown', claim_ids: [], note: null } }), today), 'unknown');
  assert.equal(lawCategory({}, today), 'unknown');
});

test('jurisdictionSummary: unknown never implies no law; mixed statuses flagged', () => {
  const none = jurisdictionSummary({ assessment: { sectors: { adult_content: 'not_assessed' } } }, null);
  assert.equal(none.category, 'not_assessed');
  const assessed = jurisdictionSummary({ assessment: { sectors: { adult_content: 'assessed' } } }, { laws: [] });
  assert.equal(assessed.category, 'no_law_found');
  const doc = { laws: [makeLaw(), makeLaw({ id: 'ZZ-B', sectors: ['social_media'], status: { legislative: 'proposed', enforcement: 'not_commenced', claim_ids: [], note: null }, instrument_type: 'proposal' })] };
  const s = jurisdictionSummary({ assessment: { sectors: {} } }, doc, 'all', '2026-12-11');
  assert.equal(s.category, 'in_force');
  assert.equal(s.mixed, true);
  assert.deepEqual(s.categories, ['in_force', 'proposed']);
  const social = jurisdictionSummary({ assessment: { sectors: {} } }, doc, 'social_media', '2026-12-11');
  assert.equal(social.category, 'proposed');
  assert.equal(social.mixed, false);
});

test('real data: New York SAFE for Kids is social media, not adult content', () => {
  const ny = agg.regulations['US-NY'];
  assert.ok(ny.laws.length >= 1);
  for (const l of ny.laws) assert.ok(!l.sectors.includes('adult_content'), l.id);
  assert.equal(jurisdictionSummary(byId.get('US-NY'), ny, 'adult_content').category, byId.get('US-NY').assessment.sectors.adult_content === 'assessed' ? 'no_law_found' : 'not_assessed');
});

test('real data: Texas HB 1181 shows a partial injunction rather than whole-law', () => {
  const law = agg.regulations['US-TX'].laws.find((l) => l.id.includes('HB1181'));
  assert.ok(law);
  assert.equal(law.status.enforcement, 'partly_enjoined');
  assert.ok(law.litigation.every((l) => l.scope !== 'whole_law'));
});

test('penalty formatting handles amounts, ranges, percentages and unknowns', () => {
  assert.equal(formatPenaltyAmount({ amount: 10000, currency: 'USD', unit: 'per_day' }), '$10,000 per day');
  assert.equal(formatPenaltyAmount({ amount_min: 500, amount_max: 10000, currency: 'USD', unit: 'per_violation' }), '$500 – $10,000 per violation');
  assert.equal(formatPenaltyAmount({ amount_max: 250000, currency: 'USD', unit: 'total' }), 'up to $250,000');
  assert.equal(formatPenaltyAmount({ percentage: 10, turnover_basis: 'Brazil group revenue' }), '10% of Brazil group revenue');
  assert.equal(formatPenaltyAmount({}), 'Amount not recorded');
  assert.match(formatPenaltyAmount({ amount: 5, currency: 'ZZZ' }), /5/);
  assert.match(penaltySummary({ penalties_status: 'unknown', penalties: [] }), /unknown/i);
  assert.match(penaltySummary({ penalties_status: 'none', penalties: [] }), /No penalties/);
  assert.equal(penaltySummary({ penalties_status: 'listed', penalties: [{}] }), null);
});

test('topology mapping uses explicit ids and name fallbacks', () => {
  const index = indexJurisdictions(J);
  const ge = byId.get('GE');
  const feat = { id: ge.topology.id, properties: { name: 'Georgia' } };
  assert.equal(jurisdictionForFeature(index, 'countries', feat).id, 'GE');
  const ga = byId.get('US-GA');
  assert.equal(jurisdictionForFeature(index, 'states', { id: ga.topology.id, properties: { name: 'Georgia' } }).id, 'US-GA');
  assert.equal(jurisdictionForFeature(index, 'countries', { id: 'nope', properties: { name: 'Nowhere' } }), null);
});

test('product suggestions follow the legacy fallback order and are never classified without approval', () => {
  const p = agg.products;
  assert.equal(productSuggestions(p, byId.get('AQ')).kind, 'none');
  assert.equal(productSuggestions(p, byId.get('EU')).kind, 'none');
  assert.equal(productSuggestions(p, byId.get('US-AZ')).kind, Object.hasOwn(p.jurisdictions, 'US-AZ') ? 'jurisdiction' : 'us-default');
  assert.equal(productSuggestions(p, byId.get('GE')).kind, Object.hasOwn(p.jurisdictions, 'GE') ? 'jurisdiction' : 'world-default');
  assert.equal(productSuggestions(null, byId.get('GE')).kind, 'none');
  const all = [...p.defaults.world, ...p.defaults['US-subdivision'], ...Object.values(p.jurisdictions).flat()];
  assert.ok(all.length > 0);
  if (!p.commercial_owner_approval) for (const s of all) assert.equal(s.classification, 'pending');
});

test('EU membership surfaces parent regimes for members', () => {
  assert.ok(parentRegimes(J, 'FR').some((j) => j.id === 'EU'));
  assert.equal(parentRegimes(J, 'US-AZ').length, 0);
});

test('lawRows / filterRows', () => {
  const rows = lawRows(agg, '2026-12-11');
  assert.equal(rows.length, Object.values(agg.regulations).reduce((n, d) => n + d.laws.length, 0));
  assert.ok(filterRows(rows, { text: 'arizona' }).every((r) => r.jurisdictionId === 'US-AZ'));
  assert.ok(filterRows(rows, { sector: 'app_store' }).every((r) => r.law.sectors.includes('app_store')));
  assert.ok(filterRows(rows, { category: 'upcoming' }).every((r) => r.category === 'upcoming'));
  const dated = filterRows(rows, { effectiveFrom: '2027-01-01' });
  assert.ok(dated.every((r) => [r.effective, ...r.commencements.map((p) => p.commencement)]
    .some((date) => date && date >= '2027-01-01')));
  assert.ok(filterRows(rows, { minAge: 16 }).every((r) => r.minimumAge === 16));
  assert.ok(filterRows(rows, { method: 'identification' }).every((r) => r.methods.some((m) => /identification/i.test(m))));
  assert.ok(filterRows(rows, { method: 'CPF' }).some((r) => r.law.id === 'BR-L15211'));
  for (const jid of ['BR', 'IE', 'PL']) {
    assert.ok(filterRows(rows, { method: 'self-declaration' }).some((r) => r.jurisdictionId === jid));
  }
  assert.equal(filterRows(rows, {}).length, rows.length);
});

test('provision commencements remain distinct from the law effective date and are filterable', () => {
  const rows = lawRows(agg, '2026-12-11');
  const row = rows.find((r) => r.law.id === 'AU-ARM-CODES');
  assert.ok(row);
  assert.equal(row.effective, null);
  assert.deepEqual(row.commencements, [
    { provision: 'First tranche of codes', commencement: '2025-12-27' },
    { provision: 'Second tranche of codes', commencement: '2026-03-09' }
  ]);
  const filtered = filterRows(rows, { effectiveFrom: '2026-03-01', effectiveTo: '2026-12-31' });
  assert.ok(filtered.includes(row));
  assert.ok(filtered.every((r) => [r.effective, ...r.commencements.map((p) => p.commencement)]
    .some((date) => date && date >= '2026-03-01' && date <= '2026-12-31')));
  assert.ok(!filterRows(rows, { effectiveFrom: '2026-04-01' }).includes(row));
  assert.ok(filterRows(rows, { effectiveFrom: '2025-11-01', effectiveTo: '2025-11-30' })
    .some((r) => r.law.id === 'IT-AGCOM-AV'));
});

test('safeUrl allows only http(s)', () => {
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('data:text/html,x'), null);
  assert.equal(safeUrl('not a url'), null);
  assert.equal(safeUrl('https://example.org/a'), 'https://example.org/a');
});

test('label falls back without implying a value', () => {
  assert.equal(label(ENFORCEMENT_LABELS, null), 'Unknown');
  assert.equal(label(ENFORCEMENT_LABELS, 'weird'), 'weird');
});

test('North Carolina PAVE Act is retained with its codification (N.C. Gen. Stat. §§ 66-500 to 66-501) and 2024-01-01 effective date', () => {
  const recs = agg.regulations['US-NC'];
  assert.ok(recs);
  const law = recs.laws.find((l) => l.id === 'US-NC-PAVE');
  assert.ok(law);
  assert.match(law.name, /Pornography Age Verification Enforcement Act \(PAVE Act\)/);
  assert.match(law.reference, /66-500 to 66-501/);
  assert.match(law.reference, /Chapter 66, Article 51/);
  assert.equal(law.dates.effective, '2024-01-01');
  assert.deepEqual(law.sectors, ['adult_content']);
  assert.notEqual(law.evidence.state, 'verified');
  assert.equal(law.minimum_age.value, 18);
  assert.match(law.claims.find((c) => law.scope_claim_ids.includes(c.id)).text, /publishes or distributes material harmful to minors/);
  assert.match(law.claims.find((c) => law.threshold_claim_ids.includes(c.id)).text, /33\.3%/);
  assert.ok(law.methods.prohibited.some((m) => /identifying information/.test(m)));
  assert.ok(law.penalties.every((p) => p.actor === 'private_plaintiff'));
  assert.ok(law.claims.every((c) => c.evidence_state === 'pending'));
  const nc = byId.get('US-NC');
  assert.ok(nc.regulation_file);
  assert.notEqual(jurisdictionSummary(nc, recs, 'adult_content').category, 'not_assessed');
  assert.equal(resolveUrlState('?select=North Carolina', J).jurisdictionId, 'US-NC');
});
