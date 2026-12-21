import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peerId } from '../js/net.js';

test('peerId namespaces and lowercases the room code', () => {
  assert.equal(peerId('KQZP'), 'brainwave-v1-kqzp');
  assert.equal(peerId(' kqzp '), 'brainwave-v1-kqzp');
});
