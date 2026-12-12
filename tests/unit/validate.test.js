import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAll } from '../../scripts/lib/validate.js';
import { sources } from '../helpers/fixtures.js';

const opts = { today: '2026-12-11', checkGenerated: false, checkTopology: false };
const lawOf = (src, jid, i = 0) => src.regulationFiles.find((r) => r.doc.jurisdiction_id === jid).doc.laws[i];
const run = (mutate) => {
  const src = sources();
  mutate(src);
  return validateAll(src, opts).errors.join('\n');
};

test('committed dataset is valid (including topology and generated files)', () => {
  const { errors } = validateAll(sources(), { today: '2026-12-11' });
  assert.deepEqual(errors, []);
});

test('rejects duplicated $5,000/day boilerplate outside Louisiana', () => {
  assert.match(run((s) => { lawOf(s, 'US-AZ').claims[0].text = 'Fines of up to $5,000 per day.'; }), /\$5,000 per day/);
});

test('rejects blocking-order boilerplate, IAL2 and known typos', () => {
  assert.match(run((s) => { lawOf(s, 'US-AZ').claims[0].text = 'Potential blocking orders apply.'; }), /blocking orders/);
  assert.match(run((s) => { lawOf(s, 'US-AZ').claims[0].text = 'Requires IAL2.'; }), /IAL2/);
  assert.match(run((s) => { lawOf(s, 'US-AZ').claims[0].text = 'Tennesse law'; }), /typo/);
});

test('verified evidence requires human approval and substantive review', () => {
  const out = run((s) => {
    const l = lawOf(s, 'US-AZ');
    l.evidence.state = 'verified';
    for (const c of l.claims) c.evidence_state = 'verified';
  });
  assert.match(out, /requires human_approval/);
  assert.match(out, /requires last_substantive_review/);
});

test('future review timestamps are rejected', () => {
  assert.match(run((s) => {
    const l = lawOf(s, 'US-AZ');
    l.evidence.last_substantive_review = '2099-01-01';
    l.evidence.human_approval = { approver: 'Test reviewer', date: '2099-01-01' };
  }), /future/);
});

test('future human approval dates are rejected independently of review dates', () => {
  const setVerified = (s, date) => {
    const l = lawOf(s, 'US-AZ');
    l.evidence.state = 'verified';
    l.evidence.last_substantive_review = '2026-01-01';
    l.evidence.human_approval = { approver: 'Test reviewer', date };
    for (const c of l.claims) {
      c.evidence_state = 'verified';
      if (!c.source_ids.length) c.source_ids = ['S001'];
    }
  };
  assert.equal(run((s) => setVerified(s, '2026-12-11')), '');
  assert.match(run((s) => setVerified(s, '2099-01-01')), /human_approval date is in the future/);
});

test('law approval references must not be blank', () => {
  assert.match(run((s) => {
    const l = lawOf(s, 'US-AZ');
    l.evidence.human_approval = { approver: ' \t ', date: '2026-01-01' };
    l.evidence.last_substantive_review = '2026-01-01';
  }), /schema/);
});

test('populated material fields require claim references, but unknown values do not', () => {
  const missing = (change) => run((s) => change(lawOf(s, 'US-AZ')));
  assert.match(missing((l) => { l.minimum_age = { value: 18, claim_ids: [] }; }), /minimum_age requires claim/);
  assert.match(missing((l) => { l.methods.claim_ids = []; }), /methods requires claim/);
  assert.match(missing((l) => { l.regulators.push({ name: 'Regulator', role: 'enforcement', claim_ids: [] }); }), /regulator .* requires claim/);
  assert.match(missing((l) => { l.status.claim_ids = []; }), /status requires claim/);
  assert.match(missing((l) => { l.dates.claim_ids = []; }), /dates requires claim/);
  assert.match(missing((l) => { l.dates.provisions.push({ provision: 'Part A', commencement: null, enforcement: null, claim_ids: [], note: null }); }), /provision Part A requires claim/);
  assert.equal(missing((l) => {
    l.minimum_age = null;
    l.methods = { accepted: [], prohibited: [], claim_ids: [] };
    l.regulators = [];
    l.status = { legislative: null, enforcement: 'unknown', claim_ids: [], note: null };
    l.dates = { enacted: null, effective: null, claim_ids: [], provisions: [] };
  }), '');
  const eu = sources().regulationFiles.find((r) => r.doc.jurisdiction_id === 'EU').doc.laws[0];
  assert.ok(eu.regulators.find((r) => r.name === 'National Digital Services Coordinators').claim_ids.length);
});

test('disputed claims force disputed evidence', () => {
  assert.match(run((s) => { lawOf(s, 'US-AZ').claims[0].evidence_state = 'disputed'; }), /must be disputed/);
});

test('unknown is not none: penalties_status none needs a sourced statement', () => {
  assert.match(run((s) => { const l = lawOf(s, 'US-AZ'); l.penalties_status = 'none'; l.penalties = []; }), /penalties_status none requires/);
  assert.match(run((s) => { lawOf(s, 'US-AZ').penalties_status = 'unknown'; }), /penalties present but penalties_status is unknown/);
});

test('penalty structure: currency and turnover basis required', () => {
  assert.match(run((s) => { lawOf(s, 'US-AZ').penalties[0].currency = null; }), /without currency/);
  assert.match(run((s) => { const p = lawOf(s, 'US-AZ').penalties[0]; p.percentage = 4; p.turnover_basis = null; }), /turnover_basis/);
});

test('no whole-law injunction inferred from a limited order', () => {
  assert.match(run((s) => {
    const l = lawOf(s, 'US-TX');
    l.status.enforcement = 'enjoined';
    for (const x of l.litigation) x.scope = 'specific_provisions';
  }), /whole_law/);
});

test('status consistency: vetoed bill cannot be in force', () => {
  assert.match(run((s) => { const l = lawOf(s, 'US-AZ'); l.status.legislative = 'vetoed'; }), /inconsistent/);
});

test('references: unknown sources and missing claims are errors', () => {
  assert.match(run((s) => { lawOf(s, 'US-AZ').claims[0].source_ids = ['S999']; }), /unknown source S999/);
  assert.match(run((s) => { lawOf(s, 'US-AZ').summary_claim_ids.push('US-AZ-HB2112.c99'); }), /missing claim/);
  assert.match(run((s) => { const c = lawOf(s, 'US-AZ').claims[0]; c.source_ids = []; c.origin = 'issue_candidate'; }), /has no source/);
});

test('schema: invalid ISO dates and enums are rejected', () => {
  assert.match(run((s) => { lawOf(s, 'US-AZ').dates.effective = '26/09/2025'; }), /schema/);
  assert.match(run((s) => { lawOf(s, 'US-AZ').status.enforcement = 'maybe'; }), /schema/);
  assert.match(run((s) => { lawOf(s, 'US-AZ').regualator = []; }), /schema/);
});

test('both Georgias must exist', () => {
  assert.match(run((s) => { s.jurisdictions.jurisdictions = s.jurisdictions.jurisdictions.filter((j) => j.id !== 'GE'); }), /both GE/);
});

test('products: non-pending classification requires evidence and owner approval; no unqualified compliance claims', () => {
  const out = run((s) => { s.products.defaults.world[0].classification = 'applicable'; s.products.defaults.world[0].evidence = null; });
  assert.match(out, /requires evidence/);
  assert.match(out, /commercial owner approval/);
  assert.match(run((s) => { s.products.defaults.world[0].note = 'Fully compliant with the law.'; }), /unqualified compliance/);
  assert.match(run((s) => { s.products.defaults.world[0].classification = 'certified'; }), /schema/);
  assert.match(run((s) => { s.products.defaults.world[0].note = 'Certified for this law (unverified).'; }), /must not identify/);
  const classified = (s) => {
    s.products.defaults.world[0].classification = 'applicable';
    s.products.defaults.world[0].evidence = { source_ids: ['S001'], approved_by: 'Reviewer', date: '2026-01-01' };
    s.products.commercial_owner_approval = { approver: 'Owner', date: '2026-01-01' };
  };
  assert.equal(run(classified), '');
  assert.match(run((s) => { classified(s); s.products.defaults.world[0].evidence.source_ids = []; }), /at least one source/);
  assert.match(run((s) => { classified(s); s.products.defaults.world[0].evidence.source_ids = ['S999']; }), /unknown source S999/);
  assert.match(run((s) => { classified(s); s.products.defaults.world[0].evidence.approved_by = '  '; }), /requires an approver/);
  assert.match(run((s) => { classified(s); s.products.commercial_owner_approval.approver = '  '; }), /named commercial owner approver/);
  assert.match(run((s) => { classified(s); s.products.defaults.world[0].evidence.date = '2099-01-01'; }), /evidence date is in the future/);
  assert.match(run((s) => { classified(s); s.products.commercial_owner_approval.date = '2099-01-01'; }), /commercial owner approval date is in the future/);
  assert.equal(run((s) => { classified(s); s.products.defaults.world[0].evidence.date = '2026-12-11'; s.products.commercial_owner_approval.date = '2026-12-11'; }), '');
});

test('link check results need real timestamps', () => {
  assert.match(run((s) => { s.sourceRegister.sources[0].link_check.result = 'ok'; }), /without last_checked/);
});

test('source replacements must be registered and acyclic', () => {
  assert.match(run((s) => { s.sourceRegister.sources[0].replaced_by = 'S999'; }), /unknown replacement S999/);
  assert.match(run((s) => { const a = s.sourceRegister.sources[0]; a.replaced_by = a.id; }), /replacement cycle/);
  assert.match(run((s) => {
    const [a, b] = s.sourceRegister.sources;
    a.replaced_by = b.id;
    b.replaced_by = a.id;
  }), /replacement cycle/);
});
