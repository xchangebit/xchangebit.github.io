#!/usr/bin/env node
// Minimal static file server for local preview and end-to-end tests (no dependencies).
// Usage: node scripts/serve.js [port]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib/build.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'
};
const BLOCKED = new Set(['node_modules', '.git', 'tests', 'scripts', 'test-results', 'playwright-report']);

export function resolveRequestPath(urlPath) {
  let p;
  try { p = decodeURIComponent(new URL(urlPath, 'http://x').pathname); } catch { return null; }
  if (p.includes('\0')) return null;
  const full = normalize(join(ROOT, p));
  if (full !== ROOT && !full.startsWith(ROOT + sep)) return null;
  const first = full.slice(ROOT.length + 1).split(sep)[0];
  if (BLOCKED.has(first) || first.startsWith('.')) return null;
  return full;
}

export const createStaticServer = () => createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  let file = resolveRequestPath(req.url);
  if (!file) { res.writeHead(404).end('Not found'); return; }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404).end('Not found');
  }
});
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] || process.env.PORT || 4173);
  createStaticServer().listen(port, '127.0.0.1', () => console.log(`Serving ${ROOT} at http://127.0.0.1:${port}/`));
}
