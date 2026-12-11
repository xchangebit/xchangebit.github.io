// Shared test fixtures built from the real dataset (deep-cloned so tests can mutate freely).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadSources } from '../../scripts/lib/build.js';

export const clone = (o) => structuredClone(o);
export const aggregate = () => JSON.parse(readFileSync(join(ROOT, 'data', 'generated', 'aggregate.json'), 'utf8'));
export const sources = () => clone(loadSources());

/** Minimal law record compatible with the regulation schema. */
export function makeLaw(overrides = {}) {
  const id = overrides.id || 'ZZ-TEST';
  return {
    jurisdiction_id: 'ZZ',
    id,
    name: 'Test law',
    reference: 'Test ref',
    instrument_type: 'statute',
    sectors: ['adult_content'],
    register_refs: [],
    summary_claim_ids: [`${id}.c1`],
    scope_claim_ids: [],
    threshold_claim_ids: [],
    requirement_claim_ids: [],
    exemption_claim_ids: [],
    minimum_age: { value: 18, claim_ids: [] },
    methods: { accepted: ['Government-issued identification'], prohibited: [], claim_ids: [] },
    regulators: [],
    status: { legislative: 'enacted', enforcement: 'in_force', claim_ids: [], note: null },
    dates: { enacted: null, effective: '2024-01-01', claim_ids: [], provisions: [] },
    penalties_status: 'unknown',
    penalties: [],
    litigation: [],
    enforcement_actions: [],
    conflicts: [],
    removed_claims: [],
    claims: [{ id: `${id}.c1`, text: 'Test claim', origin: 'issue_candidate', source_ids: ['S001'], locator: null, register_ref: null, evidence_state: 'pending' }],
    evidence: { state: 'pending', human_approval: null, last_substantive_review: null, notes: null },
    last_reviewed: null,
    ...overrides
  };
}
