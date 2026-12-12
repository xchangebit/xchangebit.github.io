// Installs a jsdom window as globals so browser modules can run under node:test.
import { JSDOM } from 'jsdom';

export function installDom(html = '<!doctype html><html><body></body></html>') {
  const dom = new JSDOM(html, { url: 'http://127.0.0.1/' });
  const g = globalThis;
  for (const k of ['window', 'document', 'Node', 'HTMLElement', 'HTMLFormElement']) {
    Object.defineProperty(g, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true });
  }
  return dom;
}
