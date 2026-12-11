import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA = join(ROOT, 'data');

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const strip = ({ $schema, ...rest }) => rest;

export function loadSources() {
  return {
    jurisdictions: readJson(join(DATA, 'jurisdictions.json')),
    sourceRegister: readJson(join(DATA, 'source-register.json')),
    products: readJson(join(DATA, 'products', 'yoti.json')),
    regulationFiles: readdirSync(join(DATA, 'regulations'))
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => ({ file: `data/regulations/${f}`, doc: readJson(join(DATA, 'regulations', f)) }))
  };
}

/** Deterministic aggregate consumed by the front end (no timestamps so it can be checked for staleness). */
export function buildAggregate(src = loadSources()) {
  const regulations = {};
  for (const { doc } of src.regulationFiles) regulations[doc.jurisdiction_id] = strip(doc);
  const sources = {};
  for (const s of src.sourceRegister.sources) sources[s.id] = s;
  return {
    format_version: 1,
    tracked_sectors: src.jurisdictions.tracked_sectors,
    jurisdictions: src.jurisdictions.jurisdictions,
    regulations,
    sources,
    products: strip(src.products)
  };
}

export function buildManifest(src = loadSources()) {
  const files = [
    'data/jurisdictions.json',
    'data/source-register.json',
    'data/products/yoti.json',
    ...src.regulationFiles.map((r) => r.file)
  ].map((f) => ({ path: f, sha256: sha256(join(ROOT, f)) }));
  const laws = src.regulationFiles.flatMap((r) => r.doc.laws);
  const claims = laws.flatMap((l) => l.claims);
  const count = (arr, fn) => arr.reduce((acc, x) => { const k = fn(x); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
  const usAdult = src.regulationFiles
    .filter((r) => r.doc.jurisdiction_id.startsWith('US-'))
    .filter((r) => r.doc.laws.some((l) => l.sectors.includes('adult_content') && l.status.legislative === 'enacted'))
    .map((r) => r.doc.jurisdiction_id);
  return {
    format_version: 1,
    files,
    counts: {
      jurisdictions: src.jurisdictions.jurisdictions.length,
      jurisdictions_with_records: src.regulationFiles.length,
      laws: laws.length,
      claims: claims.length,
      claims_by_evidence_state: count(claims, (c) => c.evidence_state),
      laws_by_enforcement_status: count(laws, (l) => l.status.enforcement),
      sources: src.sourceRegister.sources.length,
      sources_independently_verified: src.sourceRegister.sources.filter((s) => s.independently_verified).length,
      us_adult_content_enacted_candidates: usAdult.length,
      us_adult_content_human_verified: src.regulationFiles
        .filter((r) => usAdult.includes(r.doc.jurisdiction_id))
        .filter((r) => r.doc.laws.some((l) => l.sectors.includes('adult_content') && l.evidence.state === 'verified')).length
    },
    us_adult_content_enacted_candidate_ids: usAdult
  };
}

export const stringify = (obj) => JSON.stringify(obj, null, 2) + '\n';
