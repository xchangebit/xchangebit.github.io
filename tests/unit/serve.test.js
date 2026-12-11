import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { resolveRequestPath } from '../../scripts/serve.js';
import { ROOT } from '../../scripts/lib/build.js';

test('static server resolves site files and blocks traversal and private directories', () => {
  assert.equal(resolveRequestPath('/index.html'), join(ROOT, 'index.html'));
  assert.equal(resolveRequestPath('/data/generated/aggregate.json?x=1'), join(ROOT, 'data', 'generated', 'aggregate.json'));
  assert.equal(resolveRequestPath('/../etc/passwd'), join(ROOT, 'etc', 'passwd'));
  assert.equal(resolveRequestPath('/%2e%2e/%2e%2e/etc/passwd'), join(ROOT, 'etc', 'passwd'));
  assert.equal(resolveRequestPath('/.git/config'), null);
  assert.equal(resolveRequestPath('/node_modules/d3/package.json'), null);
  assert.equal(resolveRequestPath('/scripts/serve.js'), null);
  assert.equal(resolveRequestPath('/a%00b'), null);
});
