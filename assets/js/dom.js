// Minimal safe DOM builder: text is always assigned via textContent, never parsed as HTML.
import { safeUrl } from './model.js';

/**
 * el('p', { class: 'x', 'aria-label': 'y' }, 'text', childNode, [more])
 * Event handlers can be passed as on: { click: fn }.
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'on') {
      for (const [evt, fn] of Object.entries(v)) node.addEventListener(evt, fn);
    } else if (k === 'href') {
      const url = v.startsWith('#') || v.startsWith('?') ? v : safeUrl(v);
      if (url) node.setAttribute('href', url);
    } else if (k === 'text') {
      node.textContent = String(v);
    } else if (k === 'class') {
      node.className = v;
    } else if (k === 'dataset') {
      for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = dv;
    } else if (v === true) {
      node.setAttribute(k, '');
    } else {
      node.setAttribute(k, String(v));
    }
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

/** External link that opens in a new tab safely; returns plain text if the URL is not http(s). */
export function externalLink(url, text, title) {
  const href = safeUrl(url);
  if (!href) return document.createTextNode(text);
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', title: title || null }, text);
}
