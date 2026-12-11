// Commercial product suggestions, rendered separately from legal methodology.
import { el } from './dom.js';
import { productSuggestions } from './model.js';

const CLASSIFICATION_LABELS = {
  certified: 'Certified (evidence on file)',
  applicable: 'Applicable (evidence on file)',
  conditional: 'Conditional (evidence on file)',
  pending: 'Pending review – not assessed against the law',
  not_applicable: 'Not applicable'
};

export function renderProducts(container, products, jurisdiction, name) {
  const { kind, items } = productSuggestions(products, jurisdiction);
  const nodes = [
    el('p', { class: 'commercial-disclaimer' }, products?.disclaimer || 'Commercial suggestions only.')
  ];
  if (!products) {
    nodes.push(el('p', { class: 'unknown' }, 'Product data unavailable.'));
  } else if (kind === 'none') {
    nodes.push(el('p', {}, `No suggested solutions for ${name}.`));
  } else {
    if (kind !== 'jurisdiction') nodes.push(el('p', { class: 'muted' }, kind === 'us-default' ? 'Default US suggestions (not specific to any state law).' : 'Default suggestions (not specific to any law).'));
    const byId = new Map(products.products.map((p) => [p.id, p]));
    const groups = new Map();
    for (const it of items) {
      const key = it.context || '';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it);
    }
    for (const [context, list] of groups) {
      if (context) nodes.push(el('h4', {}, context));
      nodes.push(el('ul', { class: 'info-list' }, list.map((it) => {
        const p = byId.get(it.product);
        return el('li', { dataset: { product: it.product, classification: it.classification } },
          p ? p.name : it.product,
          p && p.provider === 'third_party' ? el('span', { class: 'muted' }, ' (third-party scheme)') : null,
          ' ', el('span', { class: `badge badge-product-${it.classification}` }, CLASSIFICATION_LABELS[it.classification]),
          it.note ? el('p', { class: 'product-note' }, it.note) : null);
      })));
    }
  }
  container.replaceChildren(...nodes);
}
