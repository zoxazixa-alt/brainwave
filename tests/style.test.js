import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const CSS = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
const rule = selector => CSS.match(new RegExp('^' + selector.replace('.', '\\.') + ' \\{[^}]*\\}', 'm'))?.[0] ?? '';

// Older TV browsers drop a declaration that uses container units, so the room code needs a plain size first.
test('the room code keeps a big size where container units are not supported', () => {
  const sizes = [...rule('.code').matchAll(/font-size:\s*([^;]+);/g)].map(m => m[1]);
  assert.ok(sizes.length >= 2, rule('.code'));
  assert.match(sizes[0], /^\d+px$/);
  assert.ok(Number.parseInt(sizes[0]) >= 40, sizes[0]);
  assert.match(sizes.at(-1), /cqi/);
});
