// D3 map rendering. Features are joined to jurisdictions by explicit topology IDs (not names).
import { jurisdictionForFeature, jurisdictionSummary, CATEGORIES } from './model.js';
import { displayName } from './regulations.js';

export function createMap(svgNode, { world, us, aggregate, index, onSelect, today }) {
  const d3 = globalThis.d3;
  const topojson = globalThis.topojson;
  const svg = d3.select(svgNode);
  const { width, height } = svgNode.getBoundingClientRect();
  svg.attr('viewBox', `0 0 ${width} ${height}`);

  // Same projection, zoom extent and presets as the original page.
  const projection = d3.geoMercator().scale(width / 2 / Math.PI).translate([width / 2, height / 1.5]);
  const path = d3.geoPath().projection(projection);
  const g = svg.append('g');
  const zoom = d3.zoom().scaleExtent([1, 10]).on('zoom', (event) => g.attr('transform', event.transform));
  svg.call(zoom);

  // Zoom presets kept for the legacy ?zoom=NA|EU deep links. They are defined by geographic bounds
  // ([west, south], [east, north]) rather than the original pixel offsets, so they frame the region at any map size.
  const zoomPresets = {
    NA: [[-170, 12], [-50, 72]],
    EU: [[-25, 34], [45, 71]],
    WORLD: null
  };

  const countries = topojson.feature(world, world.objects.countries).features.map((f) => ({ f, object: 'countries' }));
  const states = topojson.feature(us, us.objects.states).features.map((f) => ({ f, object: 'states' }));
  const items = [...countries, ...states].map((d) => ({ ...d, j: jurisdictionForFeature(index, d.object, d.f) }));

  const featureById = new Map();
  for (const d of items) if (d.j) featureById.set(d.j.id, d.f);

  const paths = g.selectAll('path')
    .data(items)
    .enter().append('path')
    .attr('class', (d) => (d.object === 'states' ? 'state' : 'country'))
    .attr('d', (d) => path(d.f))
    .attr('data-id', (d) => d.j?.id || null)
    .on('click', (event, d) => d.j && onSelect(d.j.id));

  paths.append('title').text((d) => (d.j ? displayName(d.j) : d.f.properties?.name || ''));

  function update(sector) {
    paths.each(function (d) {
      const node = d3.select(this);
      const summary = d.j ? jurisdictionSummary(d.j, aggregate.regulations[d.j.id], sector, today) : { category: 'not_assessed', mixed: false, categories: [] };
      node.attr('class', `${d.object === 'states' ? 'state' : 'country'} cat-${summary.category}${summary.mixed ? ' mixed' : ''}${node.classed('selected') ? ' selected' : ''}`);
      node.attr('data-category', summary.category);
      const hasRecords = d.j && aggregate.regulations[d.j.id];
      if (hasRecords) {
        const statusText = summary.mixed ? `mixed: ${summary.categories.map((c) => CATEGORIES[c].label).join(', ')}` : CATEGORIES[summary.category].label;
        node.attr('tabindex', 0).attr('role', 'button').attr('aria-label', `${displayName(d.j)}: ${statusText}`);
      } else {
        node.attr('tabindex', null).attr('role', null).attr('aria-label', null);
      }
    });
  }

  paths.on('keydown', (event, d) => {
    if ((event.key === 'Enter' || event.key === ' ') && d.j) {
      event.preventDefault();
      onSelect(d.j.id);
    }
  });

  function transition(t, duration) {
    (duration ? svg.transition().duration(duration) : svg).call(zoom.transform, t);
  }

  function zoomToBounds(b, duration) {
    const dx = b[1][0] - b[0][0];
    const dy = b[1][1] - b[0][1];
    const x = (b[0][0] + b[1][0]) / 2;
    const y = (b[0][1] + b[1][1]) / 2;
    const scale = Math.max(1, Math.min(10, 0.9 / Math.max(dx / width, dy / height)));
    transition(d3.zoomIdentity.translate(width / 2 - scale * x, height / 2 - scale * y).scale(scale), duration);
  }

  function zoomToJurisdiction(id, duration = 750) {
    const f = featureById.get(id);
    if (!f) return false;
    zoomToBounds(path.bounds(f), duration);
    return true;
  }

  function applyPreset(key, duration = 750) {
    if (!(key in zoomPresets)) return false;
    const geo = zoomPresets[key];
    if (!geo) {
      transition(d3.zoomIdentity, duration);
      return true;
    }
    const [[w, s], [e, n]] = geo;
    const p1 = projection([w, n]);
    const p2 = projection([e, s]);
    zoomToBounds([p1, p2], duration);
    return true;
  }

  function select(id, duration) {
    paths.classed('selected', (d) => d.j?.id === id);
    paths.attr('aria-pressed', (d) => (d.j && aggregate.regulations[d.j.id] ? String(d.j.id === id) : null));
    // Bring the selection to the front so its outline is visible (except the US, which would cover its states).
    paths.filter((d) => d.j?.id === id && id !== 'US').raise();
    return zoomToJurisdiction(id, duration);
  }

  return { update, select, applyPreset, hasFeature: (id) => featureById.has(id) };
}
