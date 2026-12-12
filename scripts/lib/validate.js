import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { ROOT, DATA, buildAggregate, buildManifest, stringify } from './build.js';
import { resolveReplacement } from './source-replacements.js';

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

export const BOILERPLATE_PATTERNS = [
  { re: /\$5,000 per day/i, allow: ['US-LA'], why: 'duplicated "$5,000 per day" boilerplate' },
  { re: /potential blocking orders/i, allow: [], why: 'unsupported "potential blocking orders" boilerplate' },
  { re: /\bIAL ?2\b/, allow: [], why: 'IAL2 requirement (removed under C01/C13; add only with operative statute support)' }
];
export const TYPO_PATTERNS = [/\bAntartica\b/, /\bTennesse\b/, /\bMIT ID\b/];

const CLAIM_REF_FIELDS = ['summary_claim_ids', 'scope_claim_ids', 'threshold_claim_ids', 'requirement_claim_ids', 'exemption_claim_ids'];

function makeAjv() {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  for (const name of ['regulation', 'jurisdictions', 'source-register', 'products']) {
    ajv.addSchema(readJson(join(DATA, 'schema', `${name}.schema.json`)), name);
  }
  return ajv;
}

function schemaErrors(ajv, name, doc, file, errors) {
  const validate = ajv.getSchema(name);
  if (!validate(doc)) {
    for (const e of validate.errors) errors.push(`${file}: schema ${e.instancePath || '/'} ${e.message}${e.params?.allowedValues ? ` (${e.params.allowedValues.join(', ')})` : ''}`);
  }
}

/** Collects every claim id referenced from a law record. */
export function referencedClaimIds(law) {
  const ids = [];
  for (const f of CLAIM_REF_FIELDS) ids.push(...law[f]);
  if (law.minimum_age) ids.push(...law.minimum_age.claim_ids);
  ids.push(...law.methods.claim_ids, ...law.status.claim_ids, ...law.dates.claim_ids);
  for (const p of law.dates.provisions) ids.push(...p.claim_ids);
  for (const r of law.regulators) ids.push(...r.claim_ids);
  for (const p of law.penalties) ids.push(...p.claim_ids);
  for (const l of law.litigation) ids.push(...l.claim_ids);
  for (const a of law.enforcement_actions) ids.push(...a.claim_ids);
  for (const c of law.conflicts) ids.push(...c.claim_ids);
  return ids;
}

function topologyFeatures() {
  const world = readJson(join(ROOT, 'assets', 'geo', 'countries-110m.json'));
  const us = readJson(join(ROOT, 'assets', 'geo', 'states-10m.json'));
  return [
    ...world.objects.countries.geometries.map((g) => ({ object: 'countries', id: g.id ?? null, name: g.properties?.name })),
    ...us.objects.states.geometries.map((g) => ({ object: 'states', id: g.id ?? null, name: g.properties?.name }))
  ];
}

/**
 * Validates the full dataset. Returns { errors, warnings }.
 * @param src output of loadSources()
 * @param opts { today: 'YYYY-MM-DD', checkGenerated: boolean, checkTopology: boolean }
 */
export function validateAll(src, opts = {}) {
  const today = opts.today || new Date().toISOString().slice(0, 10);
  const errors = [];
  const warnings = [];
  const ajv = makeAjv();

  schemaErrors(ajv, 'jurisdictions', src.jurisdictions, 'data/jurisdictions.json', errors);
  schemaErrors(ajv, 'source-register', src.sourceRegister, 'data/source-register.json', errors);
  schemaErrors(ajv, 'products', src.products, 'data/products/yoti.json', errors);
  for (const { file, doc } of src.regulationFiles) schemaErrors(ajv, 'regulation', doc, file, errors);
  if (errors.length) return { errors, warnings };

  // Sources
  const sourceIds = new Set();
  const urls = new Map();
  for (const s of src.sourceRegister.sources) {
    if (sourceIds.has(s.id)) errors.push(`source-register: duplicate id ${s.id}`);
    sourceIds.add(s.id);
    if (urls.has(s.url)) warnings.push(`source-register: ${s.id} duplicates URL of ${urls.get(s.url)}`);
    urls.set(s.url, s.id);
    if (s.independently_verified && !s.last_substantive_reviewed) errors.push(`source-register: ${s.id} independently_verified requires last_substantive_reviewed`);
    if (s.link_check.last_checked && !s.link_check.result) errors.push(`source-register: ${s.id} link_check.last_checked set without result`);
    if (!s.link_check.last_checked && (s.link_check.result || s.link_check.http_status)) errors.push(`source-register: ${s.id} link_check result recorded without last_checked timestamp`);
    if (s.last_substantive_reviewed && s.last_substantive_reviewed > today) errors.push(`source-register: ${s.id} last_substantive_reviewed is in the future`);
  }
  const sourcesById = new Map(src.sourceRegister.sources.map((s) => [s.id, s]));
  for (const s of src.sourceRegister.sources) {
    const { error } = resolveReplacement(s, sourcesById);
    if (error) errors.push(`source-register: ${s.id} ${error}`);
  }

  // Jurisdictions
  const jurById = new Map();
  for (const j of src.jurisdictions.jurisdictions) {
    if (jurById.has(j.id)) errors.push(`jurisdictions: duplicate id ${j.id}`);
    jurById.set(j.id, j);
  }
  for (const j of src.jurisdictions.jurisdictions) {
    if (j.parent && !jurById.has(j.parent)) errors.push(`jurisdictions: ${j.id} parent ${j.parent} not found`);
    if (j.type === 'subdivision' && !j.id.startsWith(`${j.parent}-`)) errors.push(`jurisdictions: ${j.id} subdivision id must be prefixed by parent ${j.parent}`);
    for (const m of j.members || []) if (!jurById.has(m)) errors.push(`jurisdictions: ${j.id} member ${m} not found`);
    for (const s of src.jurisdictions.tracked_sectors) if (!(s in j.assessment.sectors)) errors.push(`jurisdictions: ${j.id} assessment missing tracked sector ${s}`);
  }
  if (!jurById.has('GE') || !jurById.has('US-GA')) errors.push('jurisdictions: both GE (country Georgia) and US-GA (US state) must exist');

  // Regulations
  const filesById = new Map(src.regulationFiles.map((r) => [r.doc.jurisdiction_id, r]));
  const lawIds = new Map();
  for (const { file, doc } of src.regulationFiles) {
    const jid = doc.jurisdiction_id;
    if (file !== `data/regulations/${jid}.json`) errors.push(`${file}: file name must match jurisdiction_id ${jid}`);
    const jur = jurById.get(jid);
    if (!jur) { errors.push(`${file}: unknown jurisdiction ${jid}`); continue; }
    if (jur.regulation_file !== file) errors.push(`jurisdictions: ${jid} regulation_file should be ${file}`);
    if (jur.assessment.status === 'not_assessed') errors.push(`jurisdictions: ${jid} has records but assessment status is not_assessed`);

    for (const law of doc.laws) {
      const where = `${file} ${law.id}`;
      if (law.jurisdiction_id !== jid) errors.push(`${where}: jurisdiction_id mismatch`);
      if (!law.id.startsWith(`${jid}-`)) errors.push(`${where}: law id must start with ${jid}-`);
      if (lawIds.has(law.id)) errors.push(`${where}: duplicate law id (also in ${lawIds.get(law.id)})`);
      lawIds.set(law.id, file);
      for (const s of law.sectors) {
        if (jur.assessment.sectors[s] === undefined || jur.assessment.sectors[s] === 'not_assessed') errors.push(`jurisdictions: ${jid} sector ${s} has records but is not_assessed/missing`);
      }

      // Claims
      const claimIds = new Set();
      for (const c of law.claims) {
        if (!c.id.startsWith(`${law.id}.c`)) errors.push(`${where}: claim ${c.id} must be prefixed ${law.id}.c`);
        if (claimIds.has(c.id)) errors.push(`${where}: duplicate claim ${c.id}`);
        claimIds.add(c.id);
        for (const sid of c.source_ids) if (!sourceIds.has(sid)) errors.push(`${where}: claim ${c.id} references unknown source ${sid}`);
        if (c.origin !== 'legacy_site' && c.source_ids.length === 0) errors.push(`${where}: claim ${c.id} has no source (only legacy_site claims may be unsourced)`);
        if (c.source_ids.length === 0 && c.evidence_state === 'verified') errors.push(`${where}: unsourced claim ${c.id} cannot be verified`);
        if (c.evidence_state === 'verified' && (!law.evidence.human_approval || !law.evidence.last_substantive_review)) {
          errors.push(`${where}: claim ${c.id} is verified but the law lacks human_approval and last_substantive_review`);
        }
        for (const p of BOILERPLATE_PATTERNS) if (p.re.test(c.text) && !p.allow.includes(jid)) errors.push(`${where}: claim ${c.id} contains ${p.why}`);
        for (const re of TYPO_PATTERNS) if (re.test(c.text)) errors.push(`${where}: claim ${c.id} contains known typo ${re}`);
      }
      for (const re of TYPO_PATTERNS) if (re.test(law.name)) errors.push(`${where}: name contains known typo ${re}`);
      for (const id of referencedClaimIds(law)) if (!claimIds.has(id)) errors.push(`${where}: references missing claim ${id}`);
      const requireClaims = (field, ids) => {
        if (!ids.length) errors.push(`${where}: ${field} requires claim references`);
      };
      if (law.minimum_age) requireClaims('minimum_age', law.minimum_age.claim_ids);
      if (law.methods.accepted.length || law.methods.prohibited.length) requireClaims('methods', law.methods.claim_ids);
      for (const regulator of law.regulators) requireClaims(`regulator ${regulator.name}`, regulator.claim_ids);
      if (law.status.legislative !== null || law.status.enforcement !== 'unknown' || law.status.note) requireClaims('status', law.status.claim_ids);
      if (law.dates.enacted || law.dates.effective) requireClaims('dates', law.dates.claim_ids);
      for (const provision of law.dates.provisions) requireClaims(`provision ${provision.provision}`, provision.claim_ids);
      const referenced = new Set(referencedClaimIds(law));
      for (const c of law.claims) if (!referenced.has(c.id)) warnings.push(`${where}: claim ${c.id} is not referenced by any field`);

      // Evidence
      const anyDisputed = law.claims.some((c) => c.evidence_state === 'disputed');
      const allVerified = law.claims.every((c) => c.evidence_state === 'verified');
      if (law.evidence.state === 'verified') {
        if (!allVerified) errors.push(`${where}: evidence verified but not all claims verified`);
        if (!law.evidence.human_approval) errors.push(`${where}: evidence verified requires human_approval`);
        if (!law.evidence.last_substantive_review) errors.push(`${where}: evidence verified requires last_substantive_review`);
      }
      if (anyDisputed && law.evidence.state !== 'disputed') errors.push(`${where}: has disputed claims so evidence.state must be disputed`);
      if (law.evidence.last_substantive_review && law.evidence.last_substantive_review > today) errors.push(`${where}: last_substantive_review is in the future`);
      if (law.evidence.human_approval && !law.evidence.last_substantive_review) errors.push(`${where}: human_approval requires last_substantive_review`);
      if (law.evidence.human_approval?.date > today) errors.push(`${where}: human_approval date is in the future`);

      // Penalties: unknown != none
      if (law.penalties_status === 'listed' && law.penalties.length === 0) errors.push(`${where}: penalties_status listed but no penalties`);
      if (law.penalties_status !== 'listed' && law.penalties.length > 0) errors.push(`${where}: penalties present but penalties_status is ${law.penalties_status}`);
      if (law.penalties_status === 'none' && !law.claims.some((c) => c.source_ids.length > 0 && /no (penalt|fine)/i.test(c.text))) {
        errors.push(`${where}: penalties_status none requires a sourced claim stating there are no penalties (use unknown otherwise)`);
      }
      for (const p of law.penalties) {
        const money = [p.amount, p.amount_min, p.amount_max].some((v) => v != null);
        if (money && !p.currency) errors.push(`${where}: penalty ${p.id} has an amount without currency`);
        if (p.amount != null && (p.amount_min != null || p.amount_max != null)) errors.push(`${where}: penalty ${p.id} must use either amount or a range`);
        if (p.amount_min != null && p.amount_max != null && p.amount_min > p.amount_max) errors.push(`${where}: penalty ${p.id} amount_min > amount_max`);
        if (p.percentage != null && !p.turnover_basis) errors.push(`${where}: penalty ${p.id} percentage requires turnover_basis`);
        if (!p.id.startsWith(`${law.id}.p`)) errors.push(`${where}: penalty id ${p.id} must be prefixed ${law.id}.p`);
      }

      // Status / chronology
      const { legislative, enforcement } = law.status;
      if (['proposed', 'failed', 'vetoed'].includes(legislative) && ['in_force', 'partly_enjoined', 'enjoined', 'suspended'].includes(enforcement)) {
        errors.push(`${where}: legislative ${legislative} is inconsistent with enforcement ${enforcement}`);
      }
      if (law.instrument_type === 'proposal' && legislative !== 'proposed' && legislative !== 'failed') errors.push(`${where}: proposal must have legislative status proposed or failed`);
      if (law.dates.enacted && law.dates.effective && law.dates.enacted > law.dates.effective) errors.push(`${where}: enacted date after effective date`);
      if (enforcement === 'enjoined' && !law.litigation.some((l) => l.scope === 'whole_law')) {
        errors.push(`${where}: enforcement enjoined requires a whole_law litigation record (do not infer whole-law injunction from a limited order)`);
      }
      if (enforcement === 'partly_enjoined' && !law.litigation.some((l) => l.scope === 'specific_provisions')) {
        errors.push(`${where}: partly_enjoined requires a specific_provisions litigation record`);
      }
      if (law.dates.effective && law.dates.effective <= today && enforcement === 'not_commenced') warnings.push(`${where}: effective date ${law.dates.effective} has passed but enforcement is not_commenced – review`);
      if (law.dates.effective && law.dates.effective > today && enforcement === 'in_force') warnings.push(`${where}: effective date ${law.dates.effective} is in the future but enforcement is in_force – rendered as upcoming`);
      for (const pr of law.dates.provisions) {
        if (pr.commencement && pr.commencement <= today && pr.enforcement === 'not_commenced') warnings.push(`${where}: provision "${pr.provision}" commencement passed but not_commenced – review`);
      }
      if (law.last_reviewed && law.last_reviewed > today) errors.push(`${where}: last_reviewed is in the future`);
    }
  }
  for (const j of src.jurisdictions.jurisdictions) {
    if (j.regulation_file && !filesById.has(j.id)) errors.push(`jurisdictions: ${j.id} regulation_file ${j.regulation_file} does not exist`);
    if (!j.regulation_file && j.assessment.status === 'in_review') warnings.push(`jurisdictions: ${j.id} in_review without records`);
  }

  // Products
  const productIds = new Set(src.products.products.map((p) => p.id));
  const checkSuggestions = (list, where, jid) => {
    for (const s of list) {
      if (!productIds.has(s.product)) errors.push(`products ${where}: unknown product ${s.product}`);
      for (const lid of s.law_ids) {
        if (!lawIds.has(lid)) errors.push(`products ${where}: unknown law ${lid}`);
        else if (jid && !lid.startsWith(`${jid}-`)) errors.push(`products ${where}: law ${lid} does not belong to ${jid}`);
      }
      if (s.classification !== 'pending') {
        if (!s.evidence) errors.push(`products ${where}: ${s.product} classification ${s.classification} requires evidence`);
        if (!src.products.commercial_owner_approval) errors.push(`products ${where}: ${s.product} classification ${s.classification} requires commercial owner approval`);
        if (s.evidence && (!s.evidence.approved_by.trim() || !s.evidence.source_ids.length)) errors.push(`products ${where}: ${s.product} evidence requires an approver and at least one source`);
        for (const sid of s.evidence?.source_ids || []) if (!sourceIds.has(sid)) errors.push(`products ${where}: ${s.product} evidence references unknown source ${sid}`);
        if (src.products.commercial_owner_approval && !src.products.commercial_owner_approval.approver.trim()) errors.push(`products ${where}: ${s.product} requires a named commercial owner approver`);
        if (s.evidence?.date > today) errors.push(`products ${where}: ${s.product} evidence date is in the future`);
        if (src.products.commercial_owner_approval?.date > today) errors.push(`products ${where}: commercial owner approval date is in the future`);
      }
      if (s.note && /\bcertif(?:ied|ication)\b/i.test(s.note)) errors.push(`products ${where}: note for ${s.product} must not identify a product as certified`);
      if (s.note && /\b(compliant|approved by)\b/i.test(s.note) && !/not (been )?verified|unverified|has not been verified|pending/i.test(s.note)) {
        errors.push(`products ${where}: note for ${s.product} makes an unqualified compliance/approval statement`);
      }
    }
  };
  checkSuggestions(src.products.defaults.world, 'defaults.world');
  checkSuggestions(src.products.defaults['US-subdivision'], 'defaults.US-subdivision');
  for (const [jid, list] of Object.entries(src.products.jurisdictions)) {
    if (!jurById.has(jid)) errors.push(`products: unknown jurisdiction ${jid}`);
    checkSuggestions(list, jid, jid);
  }
  for (const jid of src.products.no_suggestions) if (!jurById.has(jid)) errors.push(`products: no_suggestions unknown jurisdiction ${jid}`);

  // Topology mapping: every feature maps to exactly one jurisdiction.
  if (opts.checkTopology !== false) {
    const keyOf = (t) => `${t.object}:${t.id != null ? `id:${t.id}` : `name:${t.name}`}`;
    const mapped = new Map();
    for (const j of src.jurisdictions.jurisdictions) {
      if (!j.topology) continue;
      const k = keyOf(j.topology);
      if (mapped.has(k)) errors.push(`jurisdictions: ${j.id} and ${mapped.get(k)} share topology ${k}`);
      mapped.set(k, j.id);
    }
    const seen = new Set();
    for (const f of topologyFeatures()) {
      const k = f.id != null ? `${f.object}:id:${f.id}` : `${f.object}:name:${f.name}`;
      if (!mapped.has(k)) errors.push(`topology: feature ${k} (${f.name}) is not mapped to any jurisdiction`);
      seen.add(k);
    }
    for (const [k, id] of mapped) if (!seen.has(k)) errors.push(`jurisdictions: ${id} topology ${k} not present in map files`);
  }

  // Generated files must be up to date.
  if (opts.checkGenerated !== false) {
    try {
      const agg = readFileSync(join(DATA, 'generated', 'aggregate.json'), 'utf8');
      if (agg !== stringify(buildAggregate(src))) errors.push('data/generated/aggregate.json is out of date – run npm run build:data');
      const man = readFileSync(join(DATA, 'generated', 'manifest.json'), 'utf8');
      if (man !== stringify(buildManifest(src))) errors.push('data/generated/manifest.json is out of date – run npm run build:data');
    } catch (e) {
      errors.push(`generated data missing: ${e.message} – run npm run build:data`);
    }
  }

  return { errors, warnings };
}
