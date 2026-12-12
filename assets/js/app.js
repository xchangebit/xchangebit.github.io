// Application entry point (single implementation for index.html and the legacy age-regulations.html URL).
import { loadAll } from './data.js';
import { el } from './dom.js';
import {
  CATEGORIES, SECTOR_LABELS, indexJurisdictions, resolveUrlState, parentRegimes, lawRows, todayIso
} from './model.js';
import { renderJurisdiction, displayName } from './regulations.js';
import { renderProducts } from './products.js';
import { createMap } from './map.js';
import { populateFilterOptions, readFilters, renderTable } from './filters.js';

const $ = (id) => document.getElementById(id);

function showError(container, message) {
  container.prepend(el('div', { class: 'error', role: 'alert' }, message));
}

function renderLegend(container) {
  const items = Object.entries(CATEGORIES).map(([k, v]) => el('li', {},
    el('span', { class: `swatch cat-${k}`, 'aria-hidden': 'true' }),
    el('span', {}, el('strong', {}, v.label), ` — ${v.description}`)));
  items.push(el('li', {}, el('span', { class: 'swatch swatch-mixed', 'aria-hidden': 'true' }),
    el('span', {}, el('strong', {}, 'Dashed outline'), ' — multiple laws with different statuses (mixed).')));
  container.replaceChildren(el('ul', { class: 'legend-list' }, items));
}

function populateJurisdictionSelect(select, aggregate) {
  const byName = (a, b) => displayName(a).localeCompare(displayName(b));
  const withRecords = aggregate.jurisdictions.filter((j) => aggregate.regulations[j.id]).sort(byName);
  const others = aggregate.jurisdictions.filter((j) => !aggregate.regulations[j.id]).sort(byName);
  select.append(
    el('optgroup', { label: 'With law records' }, withRecords.map((j) => el('option', { value: j.id }, displayName(j)))),
    el('optgroup', { label: 'Not assessed' }, others.map((j) => el('option', { value: j.id }, displayName(j))))
  );
}

function populateSectorSelect(select) {
  for (const [k, v] of Object.entries(SECTOR_LABELS)) select.append(el('option', { value: k }, v));
}

function updateUrl(mutator) {
  const url = new URL(window.location.href);
  mutator(url.searchParams);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

export async function start() {
  const today = todayIso();
  const infoTitle = $('info-title');
  const infoContent = $('info-content');
  const productsContent = $('products-content');
  const announcer = $('announcer');
  const mapContainer = $('map-container');
  const { aggregate, world, us, errors } = await loadAll();

  if (!aggregate) {
    showError(mapContainer, `Regulation data could not be loaded. ${errors.aggregate} Please reload the page; no regulatory information is shown.`);
    infoContent.replaceChildren(el('p', { class: 'error', role: 'alert' }, 'Regulation data unavailable.'));
    document.body.dataset.state = 'error';
    return;
  }

  const index = indexJurisdictions(aggregate.jurisdictions);
  const sectorSelect = $('map-sector');
  populateSectorSelect(sectorSelect);
  populateJurisdictionSelect($('jurisdiction-select'), aggregate);
  renderLegend($('legend'));

  let map = null;
  if (world && us) {
    try {
      map = createMap($('map'), { world, us, aggregate, index, today, onSelect: (id) => select(id, { from: 'map' }) });
    } catch (e) {
      showError(mapContainer, `The map could not be drawn (${e.message}). Use the jurisdiction list or table instead.`);
    }
  } else {
    showError(mapContainer, `Map data could not be loaded (${errors.world || errors.us}). Use the jurisdiction list or the table below instead.`);
  }

  function setSector(sector) {
    sectorSelect.value = SECTOR_LABELS[sector] ? sector : 'all';
    map?.update(sectorSelect.value);
  }

  function select(id, { from = 'ui', lawId = null, duration = 750 } = {}) {
    const j = index.byId.get(id);
    if (!j) return;
    infoTitle.textContent = displayName(j);
    renderJurisdiction(infoContent, {
      aggregate, jurisdiction: j, parents: parentRegimes(aggregate.jurisdictions, j.id), sector: sectorSelect.value, today,
      onSelect: (pid) => select(pid, { from: 'ui' })
    });
    renderProducts(productsContent, aggregate.products, j, displayName(j));
    $('jurisdiction-select').value = id;
    announcer.textContent = `Showing ${displayName(j)}.`;
    if (map) map.select(id, duration);
    if (from !== 'url') {
      updateUrl((p) => { p.delete('select'); p.delete('zoom'); p.set('jurisdiction', id); });
    }
    if (lawId) {
      const lawNode = infoContent.querySelector(`[data-law-id="${CSS.escape(lawId)}"]`);
      if (lawNode) lawNode.open = true;
    }
    if (from === 'table') infoTitle.focus();
    if (from !== 'url' && window.innerWidth < 1024) $('info-panel').scrollIntoView({ behavior: 'smooth' });
    document.body.dataset.selected = id;
  }

  // Controls
  sectorSelect.addEventListener('change', () => {
    setSector(sectorSelect.value);
    updateUrl((p) => (sectorSelect.value === 'all' ? p.delete('sector') : p.set('sector', sectorSelect.value)));
  });
  $('jurisdiction-select').addEventListener('change', (e) => e.target.value && select(e.target.value, { from: 'select' }));
  for (const btn of document.querySelectorAll('[data-zoom]')) {
    btn.addEventListener('click', () => {
      const key = btn.dataset.zoom;
      map?.applyPreset(key);
      updateUrl((p) => {
        p.delete('jurisdiction');
        p.delete('select');
        if (key === 'WORLD') p.delete('zoom');
        else p.set('zoom', key);
      });
    });
  }

  // Table
  const rows = lawRows(aggregate, today);
  const form = $('filters');
  populateFilterOptions(form, rows);
  // Only re-render when filters actually change: a blur-triggered 'change' must not replace the row a user is clicking.
  let lastFilters = null;
  const refresh = () => {
    const filters = readFilters(form);
    const key = JSON.stringify(filters);
    if (key === lastFilters) return;
    lastFilters = key;
    renderTable($('results-body'), $('results-status'), rows, filters, (jid, lawId) => select(jid, { from: 'table', lawId }));
  };
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
  form.addEventListener('reset', () => setTimeout(refresh, 0));
  form.addEventListener('submit', (e) => { e.preventDefault(); refresh(); });
  refresh();

  // Initial URL state: ?jurisdiction=, legacy ?select= (US states first), ?zoom=NA|EU, ?sector=
  const params = new URLSearchParams(window.location.search);
  setSector(params.get('sector') || 'all');
  const state = resolveUrlState(window.location.search, aggregate.jurisdictions);
  if (state.jurisdictionId) select(state.jurisdictionId, { from: 'url', duration: 0 });
  else if (state.zoom) map?.applyPreset(state.zoom, 0);
  if (state.unresolved) {
    infoContent.prepend(el('p', { class: 'error', role: 'status' }, `The jurisdiction "${state.unresolved}" in the link was not recognised.`));
  }
  const claims = rows.flatMap((r) => r.law.claims);
  const verified = claims.filter((c) => c.evidence_state === 'verified').length;
  $('data-summary').textContent = `${aggregate.jurisdictions.length} jurisdictions, ${rows.length} law records, ${claims.length} claims (${verified} verified), ${Object.keys(aggregate.sources).length} sources.`;
  document.body.dataset.state = 'ready';
}

start().catch((e) => {
  const c = document.getElementById('map-container');
  if (c) showError(c, `Unexpected error: ${e.message}`);
  document.body.dataset.state = 'error';
});
