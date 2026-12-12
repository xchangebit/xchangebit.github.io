import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkUrl, checkReplacements, classify, looksLikeSoft404, isRetryableStatus, MAX_ATTEMPTS } from '../../scripts/check-sources.js';
import { resolveReplacement } from '../../scripts/lib/source-replacements.js';

const response = (status, { headers = {}, body = '' } = {}) => ({
  status,
  headers: new Headers(headers),
  text: async () => body,
  body: { cancel: async () => {} }
});

/** Fake fetch serving a sequence of responses per URL. */
function fakeFetch(map) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const seq = map[url];
    if (!seq) throw new TypeError('fetch failed');
    const r = Array.isArray(seq) ? (seq.length > 1 ? seq.shift() : seq[0]) : seq;
    if (r instanceof Error) throw r;
    return r;
  };
  fn.calls = calls;
  return fn;
}

test('classification policy', () => {
  assert.equal(classify({ status: 200 }), 'ok');
  assert.equal(classify({ status: 200, redirected: true }), 'redirected');
  assert.equal(classify({ status: 200, soft404: true }), 'soft_404');
  assert.equal(classify({ status: 404 }), 'needs_replacement');
  assert.equal(classify({ status: 410 }), 'needs_replacement');
  assert.equal(classify({ status: 403 }), 'manual_review');
  assert.equal(classify({ status: 503 }), 'manual_review');
  assert.equal(classify({ error: 'x' }), 'network_error');
  assert.ok(isRetryableStatus(429) && isRetryableStatus(500) && !isRetryableStatus(404));
});

test('soft 404 detection checks title/heading of HTML only', () => {
  assert.ok(looksLikeSoft404('<html><title>Page not found</title></html>', 'text/html'));
  assert.ok(looksLikeSoft404('<h1>Seite nicht gefunden</h1>', 'text/html'));
  assert.ok(!looksLikeSoft404('<title>Statute 501.1737</title><p>page not found elsewhere</p>', 'text/html'));
  assert.ok(!looksLikeSoft404('Page not found', 'application/pdf'));
});

test('follows redirects and records the canonical URL', async () => {
  const f = fakeFetch({
    'https://a.example/x': response(301, { headers: { location: '/y' } }),
    'https://a.example/y': response(200, { headers: { 'content-type': 'text/html' }, body: '<title>Law</title>' })
  });
  const r = await checkUrl('https://a.example/x', { fetchImpl: f, backoffMs: 0 });
  assert.equal(r.result, 'redirected');
  assert.equal(r.final_url, 'https://a.example/y');
  assert.equal(r.http_status, 200);
  assert.match(r.last_checked, /^\d{4}-\d{2}-\d{2}T/);
});

test('bounded retries for 429/5xx then manual review; recovers if a retry succeeds', async () => {
  const f = fakeFetch({ 'https://b.example/': response(503) });
  const r = await checkUrl('https://b.example/', { fetchImpl: f, backoffMs: 0 });
  assert.equal(r.result, 'manual_review');
  assert.equal(f.calls.length, MAX_ATTEMPTS);
  const g = fakeFetch({ 'https://c.example/': [response(429), response(200, { headers: { 'content-type': 'application/pdf' } })] });
  assert.equal((await checkUrl('https://c.example/', { fetchImpl: g, backoffMs: 0 })).result, 'ok');
});

test('404 needs replacement without retries; network errors are not treated as repeal', async () => {
  const f = fakeFetch({ 'https://d.example/': response(404) });
  const r = await checkUrl('https://d.example/', { fetchImpl: f, backoffMs: 0 });
  assert.equal(r.result, 'needs_replacement');
  assert.equal(f.calls.length, 1);
  const n = await checkUrl('https://e.example/', { fetchImpl: fakeFetch({}), backoffMs: 0 });
  assert.equal(n.result, 'network_error');
  assert.equal(n.http_status, null);
});

test('redirect loops are bounded', async () => {
  const f = fakeFetch({ 'https://loop.example/': response(302, { headers: { location: 'https://loop.example/' } }) });
  const r = await checkUrl('https://loop.example/', { fetchImpl: f, backoffMs: 0, attempts: 1 });
  assert.equal(r.result, 'manual_review');
  assert.match(r.error, /redirects/);
});

test('overall deadline interrupts a retry backoff instead of recording a network error', async () => {
  const controller = new AbortController();
  const f = async () => {
    setTimeout(() => controller.abort(), 10);
    return response(503);
  };
  await assert.rejects(checkUrl('https://a.example/', {
    fetchImpl: f, backoffMs: 10000, signal: controller.signal
  }), { name: 'AbortError' });
});

test('deadline writes a partial report and fails rather than passing unchecked sources', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const fakeFetch = `
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const writeFileSync = fs.writeFileSync;
    fs.writeFileSync = (path, data, ...args) => {
      if (path === 'test-report') console.log('TEST_REPORT:' + JSON.stringify(data));
      else writeFileSync(path, data, ...args);
    };
    syncBuiltinESMExports();
    let calls = 0;
    globalThis.fetch = async (url, { signal }) => {
      if (++calls === 1) return new Response('', { status: 200 });
      return new Promise((resolve, reject) => {
        const timer = setInterval(() => {}, 1000);
        const abort = () => { clearInterval(timer); reject(signal.reason); };
        if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
      });
    };
  `;
  const preload = `data:text/javascript,${encodeURIComponent(fakeFetch)}`;
  const child = spawnSync(process.execPath, [
    `--import=${preload}`, `${root}scripts/check-sources.js`,
    '--ids=S001,S002,S003,S004,S005,S006', '--deadline-ms=100', '--report=test-report'
  ], { cwd: root, encoding: 'utf8', timeout: 5000 });
  assert.equal(child.status, 1, child.stderr);
  const reportLine = child.stdout.split('\n').find((line) => line.startsWith('TEST_REPORT:'));
  assert.ok(reportLine, child.stdout);
  const report = JSON.parse(JSON.parse(reportLine.slice('TEST_REPORT:'.length)));
  assert.equal(report.incomplete, true);
  assert.equal(report.checked, 1);
  assert.deepEqual(report.unchecked_source_ids, ['S002', 'S003', 'S004', 'S005', 'S006']);
  assert.equal(report.unresolved_replacements, null);
  assert.equal(report.results[0].result, 'ok');
});

test('replacement chains reject missing sources, self-links and cycles', () => {
  const sources = [
    { id: 'S001', replaced_by: 'S002' },
    { id: 'S002', replaced_by: 'S003' },
    { id: 'S003' }
  ];
  const byId = new Map(sources.map((s) => [s.id, s]));
  assert.equal(resolveReplacement(sources[0], byId).source.id, 'S003');
  sources[2].replaced_by = 'S999';
  assert.match(resolveReplacement(sources[0], byId).error, /unknown replacement S999/);
  sources[2].replaced_by = 'S002';
  assert.match(resolveReplacement(sources[0], byId).error, /cycle/);
  sources[0].replaced_by = 'S001';
  assert.match(resolveReplacement(sources[0], byId).error, /cycle/);
});

test('dead sources are exempt only when their terminal replacement is checked and reachable', async () => {
  const sources = [
    { id: 'S001', url: 'https://a.example/', replaced_by: 'S002' },
    { id: 'S002', url: 'https://b.example/', replaced_by: 'S003' },
    { id: 'S003', url: 'https://c.example/' }
  ];
  const failure = { id: 'S001', result: 'needs_replacement' };
  for (const [result, blocks] of [['ok', false], ['redirected', false], ['needs_replacement', true], ['soft_404', true], ['manual_review', true], ['network_error', true]]) {
    const results = [failure];
    const calls = [];
    const blocking = await checkReplacements([failure], sources, results, async (url) => {
      calls.push(url);
      return { result };
    });
    assert.deepEqual(calls, ['https://c.example/']);
    assert.equal(blocking.length > 0, blocks, result);
    assert.equal(results[1].id, 'S003');
  }
  const results = [failure, { id: 'S003', result: 'ok' }];
  assert.deepEqual(await checkReplacements([failure], sources, results, () => { throw new Error('already checked'); }), []);
  sources[2].replaced_by = 'S001';
  assert.match((await checkReplacements([failure], sources, [failure]))[0].replacement_error, /cycle/);
  sources[2].replaced_by = 'S999';
  assert.match((await checkReplacements([failure], sources, [failure]))[0].replacement_error, /unknown replacement/);
  sources[2].replaced_by = null;
  sources[2].authority = 'internal_research_note';
  assert.match((await checkReplacements([failure], sources, [failure]))[0].replacement_error, /no external replacement/);
});

test('deadline also interrupts replacement checks without recording an unfinished check', async () => {
  const controller = new AbortController();
  const failure = { id: 'S001', result: 'needs_replacement' };
  const sources = [
    { id: 'S001', replaced_by: 'S002' },
    { id: 'S002', url: 'https://replacement.example/' }
  ];
  const results = [failure];
  const check = (url) => checkUrl(url, {
    signal: controller.signal,
    fetchImpl: async (target, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      controller.abort();
    })
  });
  await assert.rejects(checkReplacements([failure], sources, results, check), { name: 'AbortError' });
  assert.deepEqual(results, [failure]);
});
