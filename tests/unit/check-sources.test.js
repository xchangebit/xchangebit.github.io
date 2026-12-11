import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkUrl, classify, looksLikeSoft404, isRetryableStatus, MAX_ATTEMPTS } from '../../scripts/check-sources.js';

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
