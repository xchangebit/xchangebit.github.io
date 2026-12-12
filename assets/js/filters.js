// Searchable/filterable table of all law records.
import { el } from './dom.js';
import { CATEGORIES, SECTOR_LABELS, EVIDENCE_LABELS, filterRows } from './model.js';

export function populateFilterOptions(form, rows) {
  const sector = form.elements.sector;
  for (const s of Object.keys(SECTOR_LABELS)) if (s !== 'all') sector.append(el('option', { value: s }, SECTOR_LABELS[s]));
  const cat = form.elements.category;
  for (const [k, v] of Object.entries(CATEGORIES)) if (k !== 'not_assessed' && k !== 'no_law_found') cat.append(el('option', { value: k }, v.label));
  const ages = [...new Set(rows.map((r) => r.minimumAge).filter((a) => a != null))].sort((a, b) => a - b);
  const age = form.elements.minAge;
  for (const a of ages) age.append(el('option', { value: String(a) }, `${a}`));
}

export function readFilters(form) {
  const f = form.elements;
  return {
    text: f.text.value,
    sector: f.sector.value,
    category: f.category.value,
    minAge: f.minAge.value,
    effectiveFrom: f.effectiveFrom.value,
    effectiveTo: f.effectiveTo.value,
    method: f.method.value
  };
}

export function renderTable(tbody, status, rows, filters, onSelect) {
  const result = filterRows(rows, filters);
  tbody.replaceChildren(...result.map((r) => el('tr', { dataset: { lawId: r.law.id } },
    el('th', { scope: 'row' }, el('button', { type: 'button', class: 'link-button', on: { click: () => onSelect(r.jurisdictionId, r.law.id) } }, r.jurisdictionName, r.jurisdictionId.startsWith('US-') ? ' (US)' : '')),
    el('td', {}, r.law.name),
    el('td', {}, r.law.sectors.map((s) => SECTOR_LABELS[s] || s).join(', ')),
    el('td', {}, el('span', { class: `badge badge-cat-${r.category}` }, CATEGORIES[r.category].label)),
    el('td', {}, `Law: ${r.effective || 'Unknown'}`,
      ...(r.commencements || []).map((p) => el('div', {}, `${p.provision}: ${p.commencement}`))),
    el('td', {}, r.minimumAge != null ? String(r.minimumAge) : 'Not recorded'),
    el('td', {}, EVIDENCE_LABELS[r.law.evidence.state]))));
  status.textContent = `${result.length} of ${rows.length} law records shown.`;
  return result;
}
