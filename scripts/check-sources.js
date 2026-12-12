#!/usr/bin/env node
// Source health checker for data/source-register.json.
//
// Policy (issue #1 §6):
//  - follow redirects to the canonical URL and record it;
//  - bounded retries for 403/429/5xx/timeouts, then flag for manual review;
//  - 404/410 => needs replacement; soft-404 pages are detected heuristically;
//  - HTTP 200 alone never verifies legal content (substantive review is separate);
//  - a retrieval failure never means a law was repealed; nothing is auto-deleted;
//  - timestamps are only those of checks actually performed.
//
// Usage:
//   node scripts/check-sources.js                 full scan, writes source-health-report.json
//   node scripts/check-sources.js --changed[=REF] only sources added/changed vs git REF (default origin/main),
//                                                 or cited by changed claims; fails on new unresolved failures
//   node scripts/check-sources.js --ids=S001,S002
//   node scripts/check-sources.js --deadline-ms=600000  stop early and report incomplete results
//   node scripts/check-sources.js --update-register   also write link_check fields back to the register
//   node scripts/check-sources.js --fail-on-persistent  exit 1 if any source needs replacement / soft 404
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { ROOT, DATA, loadSources } from './lib/build.js';
import { resolveReplacement } from './lib/source-replacements.js';

export const MAX_REDIRECTS = 5;
export const MAX_ATTEMPTS = 3;
const TIMEOUT_MS = 20000;
const USER_AGENT = 'xchangebit-source-monitor/1.0 (+https://github.com/xchangebit/xchangebit.github.io)';

export const SOFT_404_PATTERNS = [
  /page (was )?not found/i, /\b404\b[^<]{0,40}(error|not found)/i, /no longer (available|exists)/i, /does not exist/i,
  /seite (wurde )?nicht gefunden/i, /página no encontrada/i, /page introuvable/i, /nie znaleziono strony/i,
  /pagina non trovata/i, /página não encontrada/i, /halaman tidak ditemukan/i
];

export const isRetryableStatus = (s) => s === 403 || s === 408 || s === 425 || s === 429 || (s >= 500 && s <= 599);

/** Detects soft 404s: HTTP 200 pages whose title/heading indicates a missing page. */
export function looksLikeSoft404(body, contentType = '') {
  if (!body || !/html/i.test(contentType)) return false;
  const head = body.slice(0, 50000);
  const title = (head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const h1 = (head.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '';
  return SOFT_404_PATTERNS.some((re) => re.test(title) || re.test(h1));
}

/** Maps a final attempt outcome to a register result value. */
export function classify({ status, error, soft404, redirected }) {
  if (error) return 'network_error';
  if (status === 404 || status === 410) return 'needs_replacement';
  if (status >= 200 && status < 300) return soft404 ? 'soft_404' : redirected ? 'redirected' : 'ok';
  // Retryable statuses that persisted after bounded retries, and any other status, need a human look.
  return 'manual_review';
}

export const BLOCKING_RESULTS = new Set(['needs_replacement', 'soft_404']);

async function requestOnce(url, fetchImpl, signal) {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetchImpl(current, {
      redirect: 'manual',
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/pdf,application/xhtml+xml,*/*;q=0.8' },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location'), current).href;
      continue;
    }
    const contentType = res.headers.get('content-type') || '';
    let body = '';
    if (res.status >= 200 && res.status < 300 && /html|text/i.test(contentType)) body = (await res.text()).slice(0, 200000);
    else await res.body?.cancel?.();
    return { status: res.status, finalUrl: current, contentType, body };
  }
  return { status: 310, finalUrl: current, contentType: '', body: '', error: `more than ${MAX_REDIRECTS} redirects` };
}

/** Checks one URL with bounded retries. Returns a link_check-like record plus diagnostics. */
export async function checkUrl(url, { fetchImpl = globalThis.fetch, attempts = MAX_ATTEMPTS, backoffMs = 2000, signal } = {}) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    signal?.throwIfAborted();
    try {
      last = await requestOnce(url, fetchImpl, signal);
      if (last.error || !isRetryableStatus(last.status)) break;
    } catch (e) {
      signal?.throwIfAborted();
      last = { status: null, finalUrl: null, contentType: '', body: '', error: e.name === 'TimeoutError' ? 'timeout' : e.message };
    }
    if (i < attempts) await sleep(backoffMs * i, undefined, { signal });
  }
  const soft404 = last.status >= 200 && last.status < 300 && looksLikeSoft404(last.body, last.contentType);
  const redirected = !!last.finalUrl && last.finalUrl !== url;
  let result;
  if (last.status == null) result = 'network_error';
  else if (last.error) result = 'manual_review';
  else result = classify({ status: last.status, soft404, redirected });
  return {
    last_checked: new Date().toISOString(),
    result,
    http_status: last.status,
    final_url: last.finalUrl,
    error: last.error || null
  };
}

/** Check selected sources concurrently, preserving completed results if the deadline expires. */
export async function checkTargets(targets, results, { signal, check = checkUrl } = {}) {
  const queue = [...targets];
  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length && !signal?.aborted) {
      const s = queue.shift();
      let r;
      try {
        r = await check(s.url, { signal });
      } catch (error) {
        if (signal?.aborted) return;
        throw error;
      }
      results.push({ id: s.id, url: s.url, authority: s.authority, ...r, replaced_by: s.replaced_by || null });
      console.log(`${s.id} ${r.result} ${r.http_status ?? '-'} ${r.final_url && r.final_url !== s.url ? `-> ${r.final_url}` : ''}${r.error ? ` (${r.error})` : ''}`);
    }
  });
  await Promise.all(workers);
}

function gitShow(ref, path) {
  try {
    return execFileSync('git', ['show', `${ref}:${path}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

/** Source IDs that are new/changed in the register, or newly cited by claims, relative to a git ref. */
export function changedSourceIds(ref, src = loadSources()) {
  const ids = new Set();
  const baseRegister = gitShow(ref, 'data/source-register.json');
  const base = baseRegister ? new Map(JSON.parse(baseRegister).sources.map((s) => [s.id, s])) : new Map();
  for (const s of src.sourceRegister.sources) {
    const b = base.get(s.id);
    if (!b || b.url !== s.url || (b.replaced_by || null) !== (s.replaced_by || null)) ids.add(s.id);
  }
  for (const { file, doc } of src.regulationFiles) {
    const baseDoc = gitShow(ref, file);
    const baseCites = new Set();
    if (baseDoc) for (const l of JSON.parse(baseDoc).laws) for (const c of l.claims) for (const sid of c.source_ids) baseCites.add(`${c.id}|${sid}`);
    for (const l of doc.laws) for (const c of l.claims) for (const sid of c.source_ids) if (!baseCites.has(`${c.id}|${sid}`)) ids.add(sid);
  }
  return ids;
}

/** Check the terminal replacement even when it was not among the selected targets. */
export async function checkReplacements(persistent, sources, results, check = checkUrl) {
  const sourcesById = new Map(sources.map((s) => [s.id, s]));
  const checked = new Map(results.map((r) => [r.id, r]));
  const blocking = [];
  for (const failure of persistent) {
    const original = sourcesById.get(failure.id);
    const { source, error } = original ? resolveReplacement(original, sourcesById) : { error: 'source not registered' };
    if (error || !source || source.authority === 'internal_research_note') {
      blocking.push({ ...failure, replacement_error: error || 'no external replacement' });
      continue;
    }
    let result = checked.get(source.id);
    if (!result) {
      result = { id: source.id, url: source.url, authority: source.authority, ...await check(source.url), replaced_by: source.replaced_by || null };
      checked.set(source.id, result);
      results.push(result);
    }
    if (!['ok', 'redirected'].includes(result.result)) {
      blocking.push({ ...failure, replacement_error: `${source.id} is ${result.result}` });
    }
  }
  return blocking;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  const val = (name) => opt(name)?.split('=')[1];
  const deadlineMs = val('deadline-ms');
  if (opt('deadline-ms') && (!/^\d+$/.test(deadlineMs || '') || Number(deadlineMs) < 1 || Number(deadlineMs) > 2147483647)) {
    throw new Error('--deadline-ms must be an integer between 1 and 2147483647');
  }
  const signal = deadlineMs ? AbortSignal.timeout(Number(deadlineMs)) : undefined;
  const src = loadSources();
  const sourcesById = new Map(src.sourceRegister.sources.map((s) => [s.id, s]));
  const invalidReplacements = src.sourceRegister.sources.flatMap((s) => {
    const { error } = resolveReplacement(s, sourcesById);
    return error ? [`${s.id}: ${error}`] : [];
  });
  let targets = src.sourceRegister.sources;
  let mode = 'full';
  if (opt('ids')) {
    const ids = new Set(val('ids').split(','));
    targets = targets.filter((s) => ids.has(s.id));
    mode = 'ids';
  } else if (opt('changed')) {
    const ref = val('changed') || 'origin/main';
    const ids = changedSourceIds(ref, src);
    targets = targets.filter((s) => ids.has(s.id));
    mode = `changed vs ${ref}`;
  }
  // The internal issue reference is not an external legal source.
  targets = targets.filter((s) => s.authority !== 'internal_research_note');

  console.log(`Checking ${targets.length} source(s) [${mode}]. HTTP success does not verify legal content.`);
  const results = [];
  await checkTargets(targets, results, { signal });
  let blocking = [];
  if (!signal?.aborted) {
    try {
      blocking = await checkReplacements(results.filter((r) => BLOCKING_RESULTS.has(r.result)), src.sourceRegister.sources, results, (url) => checkUrl(url, { signal }));
    } catch (error) {
      if (!signal?.aborted) throw error;
    }
  }
  const incomplete = !!signal?.aborted;
  const checkedIds = new Set(results.map((r) => r.id));
  results.sort((a, b) => a.id.localeCompare(b.id));
  const persistent = results.filter((r) => BLOCKING_RESULTS.has(r.result));
  const review = results.filter((r) => r.result === 'manual_review' || r.result === 'network_error');
  const report = {
    generated_at: new Date().toISOString(),
    mode,
    checked: results.length,
    incomplete,
    unchecked_source_ids: targets.filter((s) => !checkedIds.has(s.id)).map((s) => s.id),
    summary: results.reduce((acc, r) => ({ ...acc, [r.result]: (acc[r.result] || 0) + 1 }), {}),
    note: 'Link health only. HTTP 200 does not verify legal accuracy; failures do not imply repeal. No source is removed automatically.',
    persistent_failures: persistent.map(({ id, url, result, http_status, final_url }) => ({ id, url, result, http_status, final_url })),
    unresolved_replacements: incomplete ? null : blocking.map(({ id, replacement_error }) => ({ id, reason: replacement_error })),
    invalid_replacements: invalidReplacements,
    manual_review: review.map(({ id, url, result, http_status, error }) => ({ id, url, result, http_status, error })),
    results
  };
  const out = val('report') || join(ROOT, 'source-health-report.json');
  writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  console.log(`Report written to ${out}: ${JSON.stringify(report.summary)}`);

  if (opt('update-register')) {
    const file = join(DATA, 'source-register.json');
    const reg = JSON.parse(readFileSync(file, 'utf8'));
    const byId = new Map(results.map((r) => [r.id, r]));
    for (const s of reg.sources) {
      const r = byId.get(s.id);
      if (r) s.link_check = { last_checked: r.last_checked, result: r.result, http_status: r.http_status, final_url: r.final_url };
    }
    writeFileSync(file, JSON.stringify(reg, null, 2) + '\n');
    console.log('Updated link_check fields in data/source-register.json (run npm run build:data).');
  }

  // New unresolved failures block publication in --changed mode unless an authoritative replacement is documented.
  if (incomplete) {
    console.error('Blocking: source scan deadline expired; report contains only completed checks.');
    process.exitCode = 1;
  } else if (invalidReplacements.length || ((mode.startsWith('changed') || opt('fail-on-persistent')) && blocking.length)) {
    console.error(`Blocking: ${[...invalidReplacements, ...blocking.map((r) => `${r.id} (${r.result}; ${r.replacement_error})`)].join(', ')} – add a working authoritative replacement (replaced_by) or fix the URL.`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!existsSync(join(DATA, 'source-register.json'))) {
    console.error('data/source-register.json not found');
    process.exit(1);
  }
  main().catch((e) => { console.error(e); process.exit(1); });
}
