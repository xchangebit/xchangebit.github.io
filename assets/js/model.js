// Pure, DOM-free logic shared by the browser app, the validator and the tests.

export const SECTOR_LABELS = {
  all: 'All sectors',
  adult_content: 'Adult content',
  social_media: 'Social media',
  app_store: 'App stores',
  device_os: 'Devices / operating systems',
  general_online_safety: 'General online safety',
  data_protection: 'Data protection',
  audiovisual: 'Audiovisual / video-sharing'
};

export const LEGISLATIVE_LABELS = {
  proposed: 'Proposed',
  enacted: 'Enacted',
  failed: 'Failed',
  vetoed: 'Vetoed',
  repealed: 'Repealed'
};

export const ENFORCEMENT_LABELS = {
  not_commenced: 'Not yet commenced',
  in_force: 'In force',
  partly_enjoined: 'Partly enjoined',
  enjoined: 'Enjoined',
  suspended: 'Suspended',
  unknown: 'Enforcement status unknown'
};

export const EVIDENCE_LABELS = {
  pending: 'Unverified – evidence pending',
  verified: 'Verified (human approved)',
  disputed: 'Disputed – conflicting evidence',
  stale: 'Stale – review overdue'
};

export const ASSESSMENT_LABELS = {
  not_assessed: 'Not assessed',
  in_review: 'In review',
  assessed: 'Assessed',
  stale: 'Assessment stale'
};

/** Map categories, in priority order (first wins when a jurisdiction has several laws). */
export const CATEGORIES = {
  in_force: { label: 'In force (unverified)', description: 'At least one recorded law is reported to be in force.' },
  restricted: { label: 'Enjoined / suspended in part or whole', description: 'A court order or suspension reportedly affects at least part of a law.' },
  upcoming: { label: 'Enacted, not yet in force', description: 'Commencement date is in the future or not yet reached.' },
  unknown: { label: 'Status unknown / disputed', description: 'Records exist but enforcement status is unknown or contested.' },
  proposed: { label: 'Proposed / draft only', description: 'Only proposals, drafts or non-binding instruments are recorded.' },
  inactive: { label: 'Failed, vetoed or repealed', description: 'Only failed, vetoed or repealed measures are recorded.' },
  no_law_found: { label: 'Assessed: no law found', description: 'Researched for this sector and no law was found.' },
  not_assessed: { label: 'Not assessed', description: 'No research recorded. Absence of data does not mean absence of law.' }
};

export const CATEGORY_ORDER = ['in_force', 'restricted', 'upcoming', 'unknown', 'proposed', 'inactive'];

export const REMEDY_LABELS = {
  civil_penalty: 'Civil penalty',
  administrative_fine: 'Administrative fine',
  private_action: 'Private right of action',
  damages: 'Damages',
  statutory_damages: 'Statutory damages',
  criminal_offence: 'Criminal offence',
  civil_enforcement: 'Civil enforcement',
  injunction: 'Injunction',
  attorney_fees: "Attorney's fees",
  tax: 'Tax',
  blocking_order: 'Blocking order',
  delisting_order: 'Delisting order',
  service_suspension: 'Service suspension'
};

export const ACTOR_LABELS = {
  attorney_general: 'Attorney General',
  private_plaintiff: 'Private plaintiff',
  prosecutor: 'Prosecutor',
  regulator: 'Regulator',
  government: 'Government',
  unknown: 'Enforcing party unknown'
};

export const UNIT_LABELS = {
  per_violation: 'per violation',
  per_day: 'per day',
  per_retention_instance: 'per instance of data retention',
  total: 'total',
  per_claim: 'per claim',
  per_instance: 'per instance',
  per_incident: 'per incident',
  per_failed_verification: 'per failed verification',
  per_user: 'per user',
  per_infraction: 'per infraction'
};

export const label = (map, key) => (key == null ? 'Unknown' : map[key] || String(key));

const isIsoDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** Today's date as ISO yyyy-mm-dd (UTC). */
export const todayIso = (now = new Date()) => now.toISOString().slice(0, 10);

/** Classifies one law into a map category. A future effective date always counts as upcoming. */
export function lawCategory(law, today = todayIso()) {
  const leg = law.status?.legislative ?? null;
  const enf = law.status?.enforcement ?? 'unknown';
  if (leg === 'failed' || leg === 'vetoed' || leg === 'repealed') return 'inactive';
  if (leg === 'proposed' || ['proposal', 'recommendation', 'guidance'].includes(law.instrument_type)) return 'proposed';
  if (enf === 'enjoined' || enf === 'partly_enjoined' || enf === 'suspended') return 'restricted';
  if (enf === 'not_commenced') return 'upcoming';
  if (enf === 'in_force') {
    const eff = law.dates?.effective;
    if (isIsoDate(eff) && eff > today) return 'upcoming';
    return 'in_force';
  }
  return 'unknown';
}

export const lawMatchesSector = (law, sector) => !sector || sector === 'all' || law.sectors.includes(sector);

/**
 * Summarises a jurisdiction for the map/legend for a given sector filter.
 * Returns { category, mixed, categories, laws }.
 * Without records the result is not_assessed unless the sector was explicitly assessed (no_law_found).
 */
export function jurisdictionSummary(jurisdiction, regulationDoc, sector = 'all', today = todayIso()) {
  const laws = (regulationDoc?.laws || []).filter((l) => lawMatchesSector(l, sector));
  if (laws.length === 0) {
    const sectors = jurisdiction?.assessment?.sectors || {};
    const states = sector === 'all' ? Object.values(sectors) : [sectors[sector]];
    const assessed = states.length > 0 && states.every((s) => s === 'assessed');
    return { category: assessed ? 'no_law_found' : 'not_assessed', mixed: false, categories: [], laws };
  }
  const cats = [...new Set(laws.map((l) => lawCategory(l, today)))];
  cats.sort((a, b) => CATEGORY_ORDER.indexOf(a) - CATEGORY_ORDER.indexOf(b));
  return { category: cats[0], mixed: cats.length > 1, categories: cats, laws };
}

const formatNumber = (n) => new Intl.NumberFormat('en-US').format(n);

export function formatMoney(amount, currency) {
  if (amount == null) return null;
  if (!currency) return formatNumber(amount);
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${formatNumber(amount)}`;
  }
}

/** Human readable penalty amount. Returns 'Amount not recorded' rather than implying none. */
export function formatPenaltyAmount(p) {
  const parts = [];
  if (p.amount != null) parts.push(formatMoney(p.amount, p.currency));
  else if (p.amount_min != null && p.amount_max != null) parts.push(`${formatMoney(p.amount_min, p.currency)} – ${formatMoney(p.amount_max, p.currency)}`);
  else if (p.amount_max != null) parts.push(`up to ${formatMoney(p.amount_max, p.currency)}`);
  else if (p.amount_min != null) parts.push(`at least ${formatMoney(p.amount_min, p.currency)}`);
  if (p.percentage != null) parts.push(`${p.percentage}%${p.turnover_basis ? ` of ${p.turnover_basis}` : ''}`);
  let text = parts.length ? parts.join(' or ') : 'Amount not recorded';
  if (p.unit && p.unit !== 'total' && parts.length) text += ` ${label(UNIT_LABELS, p.unit)}`;
  if (p.cap) text += ` (cap: ${p.cap})`;
  return text;
}

export function penaltySummary(law) {
  if (law.penalties_status === 'none') return 'No penalties provided (per recorded sources).';
  if (law.penalties_status === 'unknown' || !law.penalties?.length) return 'Penalties unknown – not yet researched or not supported by sources.';
  return null;
}

/** Index helpers. */
export function indexJurisdictions(jurisdictions) {
  const byId = new Map();
  const byTopology = new Map();
  for (const j of jurisdictions) {
    byId.set(j.id, j);
    if (j.topology) {
      const key = `${j.topology.object}:${j.topology.id ?? `name:${j.topology.name}`}`;
      byTopology.set(key, j);
    }
  }
  return { byId, byTopology };
}

/** Returns the jurisdiction for a topology feature (by explicit id, falling back to an explicit name mapping). */
export function jurisdictionForFeature(index, object, feature) {
  if (feature.id != null) {
    const j = index.byTopology.get(`${object}:${feature.id}`);
    if (j) return j;
  }
  const name = feature.properties?.name;
  return index.byTopology.get(`${object}:name:${name}`) || null;
}

/**
 * Resolves the initial selection from URL search params.
 * - ?jurisdiction=<ID> (e.g. GE, US-GA, EU)
 * - ?select=<legacy map name> (US states take precedence over countries, as before; so Georgia → US-GA)
 * - ?zoom=NA|EU (applied only when no selection, as before)
 */
export function resolveUrlState(search, jurisdictions) {
  const params = new URLSearchParams(search);
  const result = { jurisdictionId: null, zoom: null, unresolved: null };
  const jur = params.get('jurisdiction');
  const sel = params.get('select');
  if (jur) {
    const id = jur.trim().toUpperCase();
    if (jurisdictions.some((j) => j.id === id)) result.jurisdictionId = id;
    else result.unresolved = jur;
  } else if (sel) {
    const match = (types) => jurisdictions.find((j) => types.includes(j.type) && (j.legacy_names.includes(sel) || j.name === sel));
    const found = match(['subdivision']) || match(['country', 'territory', 'disputed_territory']) || match(['supranational']);
    if (found) result.jurisdictionId = found.id;
    else result.unresolved = sel;
  }
  if (!result.jurisdictionId) {
    const zoom = params.get('zoom');
    if (zoom) result.zoom = zoom.toUpperCase();
  }
  return result;
}

/** Product suggestions for a jurisdiction, mirroring the legacy fallback order. */
export function productSuggestions(products, jurisdiction) {
  if (!products || !jurisdiction) return { kind: 'none', items: [] };
  if (products.no_suggestions.includes(jurisdiction.id)) return { kind: 'none', items: [] };
  const specific = products.jurisdictions[jurisdiction.id];
  if (specific) return { kind: 'jurisdiction', items: specific };
  if (jurisdiction.type === 'subdivision' && jurisdiction.parent === 'US') return { kind: 'us-default', items: products.defaults['US-subdivision'] };
  if (jurisdiction.type === 'supranational') return { kind: 'none', items: [] };
  return { kind: 'world-default', items: products.defaults.world };
}

/** Returns supranational records (e.g. EU) that apply to a member jurisdiction. */
export function parentRegimes(jurisdictions, id) {
  return jurisdictions.filter((j) => j.type === 'supranational' && Array.isArray(j.members) && j.members.includes(id));
}

/** Flattens all laws into table rows for filtering. */
export function lawRows(aggregate, today = todayIso()) {
  const byId = new Map(aggregate.jurisdictions.map((j) => [j.id, j]));
  const rows = [];
  for (const [jid, doc] of Object.entries(aggregate.regulations)) {
    const j = byId.get(jid);
    for (const law of doc.laws) {
      rows.push({
        jurisdictionId: jid,
        jurisdictionName: j ? j.name : jid,
        law,
        category: lawCategory(law, today),
        effective: law.dates?.effective ?? null,
        commencements: (law.dates?.provisions || [])
          .filter((provision) => provision.commencement)
          .map(({ provision, commencement }) => ({ provision, commencement })),
        minimumAge: law.minimum_age?.value ?? null,
        methods: [...(law.methods?.accepted || []), ...(law.methods?.prohibited || [])]
      });
    }
  }
  rows.sort((a, b) => a.jurisdictionName.localeCompare(b.jurisdictionName) || a.law.id.localeCompare(b.law.id));
  return rows;
}

/**
 * Filters rows. filters: { text, sector, category, minAge, effectiveFrom, effectiveTo, method }.
 * Rows with unknown values are excluded only when the corresponding filter is set.
 */
export function filterRows(rows, filters = {}) {
  const text = (filters.text || '').trim().toLowerCase();
  const method = (filters.method || '').trim().toLowerCase();
  const dateMatches = (row) => [row.effective, ...(row.commencements || []).map((p) => p.commencement)]
    .filter(Boolean)
    .some((date) => (!filters.effectiveFrom || date >= filters.effectiveFrom)
      && (!filters.effectiveTo || date <= filters.effectiveTo));
  return rows.filter((r) => {
    if (text && !(`${r.jurisdictionName} ${r.jurisdictionId} ${r.law.name} ${r.law.reference || ''}`.toLowerCase().includes(text))) return false;
    if (filters.sector && filters.sector !== 'all' && !r.law.sectors.includes(filters.sector)) return false;
    if (filters.category && filters.category !== 'all' && r.category !== filters.category) return false;
    if (filters.minAge != null && filters.minAge !== '' && r.minimumAge !== Number(filters.minAge)) return false;
    if ((filters.effectiveFrom || filters.effectiveTo) && !dateMatches(r)) return false;
    if (method && !r.methods.some((m) => m.toLowerCase().includes(method))) return false;
    return true;
  });
}

/** Safe external URL check (http/https only). */
export function safeUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

export function claimMap(law) {
  return new Map((law.claims || []).map((c) => [c.id, c]));
}
