// Renders jurisdiction details and every law record separately. Uses safe DOM only.
import { el, externalLink } from './dom.js';
import {
  SECTOR_LABELS, LEGISLATIVE_LABELS, ENFORCEMENT_LABELS, EVIDENCE_LABELS, ASSESSMENT_LABELS, CATEGORIES,
  REMEDY_LABELS, ACTOR_LABELS, label, lawCategory, formatPenaltyAmount, penaltySummary, claimMap, todayIso
} from './model.js';

export const ORIGIN_LABELS = {
  legacy_site: 'from legacy page',
  issue_candidate: 'issue #1 candidate',
  independent_research: 'agent research draft (not retrieved)'
};

const LITIGATION_SCOPE = {
  unknown: 'Scope of order unknown – do not assume the whole law is affected',
  specific_provisions: 'Specific provisions only',
  whole_law: 'Whole law'
};

const INSTRUMENT_LABELS = {
  statute: 'Statute', regulation: 'Regulation / rule', code: 'Code', guidance: 'Guidance (non-binding)',
  recommendation: 'Recommendation (non-binding)', proposal: 'Proposal / bill (not law)', court_order: 'Court order'
};

export function displayName(j) {
  if (!j) return 'Unknown jurisdiction';
  if (j.type === 'subdivision' && j.parent === 'US') return `${j.name} (US)`;
  return j.name;
}

export const badge = (text, kind) => el('span', { class: `badge badge-${kind}` }, text);

function sourceLinks(sourceIds, sources) {
  if (!sourceIds.length) return el('span', { class: 'cite cite-none' }, ' [no source – legacy claim]');
  const span = el('span', { class: 'cite' }, ' [');
  sourceIds.forEach((sid, i) => {
    const s = sources[sid];
    if (i) span.append(', ');
    if (!s) {
      span.append(sid);
      return;
    }
    const seen = new Set([sid]);
    let replacement = s;
    let replacementError = null;
    while (replacement.replaced_by) {
      const replacementId = replacement.replaced_by;
      if (seen.has(replacementId)) {
        replacementError = 'replacement cycle';
        break;
      }
      const next = sources[replacementId];
      if (!next) {
        replacementError = `unknown replacement ${replacementId}`;
        break;
      }
      seen.add(replacementId);
      replacement = next;
    }
    if (replacementError) {
      span.append(sid, ` (replacement unavailable: ${replacementError})`);
      return;
    }
    if (replacement !== s) {
      span.append(externalLink(
        replacement.url,
        sid,
        `${s.label} (${s.authority.replace(/_/g, ' ')}; replaced by ${replacement.id})`
      ), ` (replaced by ${replacement.id})`);
    } else {
      span.append(externalLink(s.url, sid, `${s.label} (${s.authority.replace(/_/g, ' ')}; not independently verified)`));
    }
  });
  span.append(']');
  return span;
}

function claimItem(claim, sources) {
  return el('li', { class: `claim claim-${claim.evidence_state}`, dataset: { claimId: claim.id } },
    claim.text,
    sourceLinks(claim.source_ids, sources),
    claim.evidence_state !== 'verified' ? el('span', { class: 'visually-hidden' }, ` (${EVIDENCE_LABELS[claim.evidence_state]})`) : null
  );
}

function citationsFor(ids, law, sources) {
  const claims = claimMap(law);
  const sourceIds = [...new Set(ids.flatMap((id) => claims.get(id)?.source_ids || []))];
  return sourceLinks(sourceIds, sources);
}

function claimList(title, ids, law, sources) {
  if (!ids.length) return null;
  const claims = claimMap(law);
  return el('div', { class: 'law-section' },
    el('h4', {}, title),
    el('ul', { class: 'claims' }, ids.map((id) => claims.get(id)).filter(Boolean).map((c) => claimItem(c, sources))));
}

function dl(rows) {
  const d = el('dl', { class: 'facts' });
  for (const [k, v] of rows) {
    if (v == null) continue;
    d.append(el('dt', {}, k), el('dd', {}, v));
  }
  return d;
}

function statusBadges(law, today) {
  const cat = lawCategory(law, today);
  const eff = law.dates.effective;
  const catText = cat === 'upcoming' && eff ? `${CATEGORIES[cat].label} (from ${eff})` : CATEGORIES[cat].label;
  return el('div', { class: 'badges' },
    badge(catText, `cat-${cat}`),
    law.status.legislative ? badge(`Legislative: ${label(LEGISLATIVE_LABELS, law.status.legislative)}`, 'neutral') : badge('Legislative status: not recorded', 'neutral'),
    badge(`Enforcement: ${label(ENFORCEMENT_LABELS, law.status.enforcement)}`, 'neutral'),
    badge(EVIDENCE_LABELS[law.evidence.state], `evidence-${law.evidence.state}`)
  );
}

function penaltiesSection(law, sources) {
  const section = el('div', { class: 'law-section' }, el('h4', {}, 'Penalties and remedies'));
  const summary = penaltySummary(law);
  if (summary) {
    section.append(el('p', { class: law.penalties_status === 'none' ? 'penalties-none' : 'unknown' }, summary));
    return section;
  }
  const table = el('table', { class: 'data-table penalties' },
    el('caption', { class: 'visually-hidden' }, `Penalties for ${law.name}`),
    el('thead', {}, el('tr', {}, ['Remedy', 'Enforced by', 'Amount', 'Trigger / conditions', 'Sources'].map((h) => el('th', { scope: 'col' }, h)))));
  const body = el('tbody');
  for (const p of law.penalties) {
    body.append(el('tr', { dataset: { penaltyId: p.id } },
      el('td', {}, label(REMEDY_LABELS, p.remedy)),
      el('td', {}, label(ACTOR_LABELS, p.actor)),
      el('td', {}, formatPenaltyAmount(p)),
      el('td', {}, [p.trigger, p.conditions].filter(Boolean).join(' — ') || 'Not recorded'),
      el('td', {}, citationsFor(p.claim_ids, law, sources))));
  }
  table.append(body);
  section.append(el('div', { class: 'table-scroll' }, table));
  return section;
}

function datesSection(law, sources) {
  const d = law.dates;
  const section = el('div', { class: 'law-section' }, el('h4', {}, 'Dates'),
    dl([
      ['Enacted', d.enacted || 'Unknown'],
      ['Effective', d.effective || 'Unknown'],
      ['Sources', d.claim_ids.length ? citationsFor(d.claim_ids, law, sources) : null]
    ]));
  if (d.provisions.length) {
    section.append(el('h5', {}, 'Provision-specific commencement'),
      el('ul', { class: 'plain' }, d.provisions.map((p) => el('li', {},
        el('strong', {}, p.provision), `: commencement ${p.commencement || 'unknown'}; ${label(ENFORCEMENT_LABELS, p.enforcement)}`,
        p.note ? ` — ${p.note}` : '', citationsFor(p.claim_ids, law, sources)))));
  }
  return section;
}

function litigationSection(law, sources) {
  if (!law.litigation.length) return null;
  return el('div', { class: 'law-section' }, el('h4', {}, 'Litigation'),
    el('ul', { class: 'plain' }, law.litigation.map((l) => el('li', { dataset: { litigationId: l.id } },
      el('strong', {}, l.case), l.court ? ` (${l.court})` : '', l.date ? `, ${l.date}` : ', date unknown', '. ',
      el('span', { class: 'scope' }, `Scope: ${LITIGATION_SCOPE[l.scope]}`),
      l.provisions_affected.length ? ` — affects: ${l.provisions_affected.join('; ')}` : '', '. ', l.effect,
      citationsFor(l.claim_ids, law, sources)))));
}

function evidenceSection(law, sources) {
  const e = law.evidence;
  return el('details', { class: 'law-evidence' },
    el('summary', {}, `Evidence and review (${law.claims.length} claim${law.claims.length === 1 ? '' : 's'})`),
    dl([
      ['Evidence state', EVIDENCE_LABELS[e.state]],
      ['Human approval', e.human_approval ? `${e.human_approval.approver}, ${e.human_approval.date}` : 'None – not approved'],
      ['Last substantive review', e.last_substantive_review || 'Never reviewed'],
      ['Last reviewed', law.last_reviewed || 'Not reviewed'],
      ['Notes', e.notes]
    ]),
    el('ol', { class: 'claim-register' }, law.claims.map((c) => el('li', {},
      el('code', {}, c.id), ' ', c.text, sourceLinks(c.source_ids, sources),
      el('span', { class: 'claim-meta' }, ` — ${ORIGIN_LABELS[c.origin] ?? c.origin}; ${EVIDENCE_LABELS[c.evidence_state]}${c.locator ? `; locator: ${c.locator}` : ''}`)))));
}

export function renderLaw(law, sources, { open = false, today = todayIso() } = {}) {
  const details = el('details', { class: 'law', open, dataset: { lawId: law.id } },
    el('summary', {}, el('h3', { class: 'law-title' }, law.name), statusBadges(law, today)));

  details.append(dl([
    ['Reference', law.reference || 'Not recorded'],
    ['Instrument', INSTRUMENT_LABELS[law.instrument_type] || law.instrument_type],
    ['Sectors', law.sectors.map((s) => SECTOR_LABELS[s] || s).join(', ')],
    ['Minimum age', law.minimum_age ? el('span', {}, String(law.minimum_age.value), citationsFor(law.minimum_age.claim_ids, law, sources)) : 'Not recorded'],
    ['Status note', law.status.note]
  ]));

  details.append(...[
    claimList('Summary', law.summary_claim_ids, law, sources),
    claimList('Scope', law.scope_claim_ids, law, sources),
    claimList('Thresholds', law.threshold_claim_ids, law, sources),
    claimList('Requirements', law.requirement_claim_ids, law, sources),
    claimList('Exemptions', law.exemption_claim_ids, law, sources)
  ].filter(Boolean));

  if (law.methods.accepted.length || law.methods.prohibited.length) {
    details.append(el('div', { class: 'law-section' },
      el('h4', {}, 'Methods named in the legal text (not product suggestions)'),
      law.methods.accepted.length ? el('p', {}, 'Accepted: ', law.methods.accepted.join('; '), citationsFor(law.methods.claim_ids, law, sources)) : null,
      law.methods.prohibited.length ? el('p', {}, 'Prohibited / insufficient: ', law.methods.prohibited.join('; '), citationsFor(law.methods.claim_ids, law, sources)) : null));
  }

  details.append(el('div', { class: 'law-section' }, el('h4', {}, 'Regulators / enforcing bodies'),
    law.regulators.length
      ? el('ul', { class: 'plain' }, law.regulators.map((r) => el('li', {}, r.name, ` — ${r.role.replace(/_/g, ' ')}`, citationsFor(r.claim_ids, law, sources))))
      : el('p', { class: 'unknown' }, 'Not recorded.')));

  details.append(datesSection(law, sources), penaltiesSection(law, sources));
  const lit = litigationSection(law, sources);
  if (lit) details.append(lit);

  if (law.enforcement_actions.length) {
    details.append(el('div', { class: 'law-section' }, el('h4', {}, 'Enforcement actions'),
      el('ul', { class: 'plain' }, law.enforcement_actions.map((a) => el('li', {},
        `${a.date || 'Date unknown'} — ${a.actor}${a.target ? ` v. ${a.target}` : ''}: ${a.description}`, citationsFor(a.claim_ids, law, sources))))));
  }
  if (law.conflicts.length) {
    details.append(el('div', { class: 'law-section conflicts' }, el('h4', {}, 'Conflicting evidence (unresolved)'),
      el('ul', { class: 'plain' }, law.conflicts.map((c) => el('li', {}, el('strong', {}, c.topic), `: ${c.description} (resolution: ${c.resolution})`, citationsFor(c.claim_ids, law, sources))))));
  }
  if (law.removed_claims.length) {
    details.append(el('details', { class: 'removed' },
      el('summary', {}, `Removed from the previous version of this page (${law.removed_claims.length})`),
      el('ul', { class: 'plain' }, law.removed_claims.map((r) => el('li', {}, el('s', {}, r.text), ` — ${r.reason}`)))));
  }
  details.append(evidenceSection(law, sources));
  return details;
}

function assessmentLine(jurisdiction) {
  const a = jurisdiction.assessment;
  const sectors = Object.entries(a.sectors).map(([s, v]) => `${SECTOR_LABELS[s] || s}: ${ASSESSMENT_LABELS[v]}`).join('; ');
  return el('p', { class: 'assessment' }, `Assessment: ${ASSESSMENT_LABELS[a.status]}. ${sectors}.`);
}

/**
 * Renders jurisdiction details into container.
 * opts: { aggregate, jurisdiction, parents: [supranational jurisdictions], onSelect, sector, today }
 */
export function renderJurisdiction(container, { aggregate, jurisdiction, parents = [], onSelect, sector = 'all', today = todayIso() }) {
  const doc = aggregate.regulations[jurisdiction.id];
  const nodes = [assessmentLine(jurisdiction)];
  if (doc?.notes?.length) nodes.push(el('ul', { class: 'notes' }, doc.notes.map((n) => el('li', {}, n))));
  if (!doc) {
    const assessed = Object.values(jurisdiction.assessment.sectors).every((s) => s === 'assessed');
    nodes.push(el('p', { class: 'unknown' }, assessed
      ? 'Assessed: no age-verification law recorded for the tracked sectors.'
      : 'No regulations recorded. This jurisdiction has not been assessed — absence of data here does not mean absence of law.'));
  } else {
    const laws = [...doc.laws].sort((a, b) => (sector !== 'all' ? Number(!a.sectors.includes(sector)) - Number(!b.sectors.includes(sector)) : 0));
    nodes.push(el('p', { class: 'law-count' }, `${laws.length} law/obligation record${laws.length === 1 ? '' : 's'}. Each is assessed separately.`));
    laws.forEach((law) => nodes.push(renderLaw(law, aggregate.sources, { open: laws.length === 1, today })));
  }
  for (const p of parents) {
    if (!aggregate.regulations[p.id]) continue;
    nodes.push(el('p', { class: 'parent-regime' }, `${displayName(jurisdiction)} is an ${p.name} member state. EU-level obligations may also apply: `,
      el('button', { type: 'button', class: 'link-button', on: { click: () => onSelect?.(p.id) } }, `View ${p.name} records`)));
  }
  container.replaceChildren(...nodes);
}
