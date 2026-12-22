import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, STRINGS, t, pickLang, ordinal, fmt } from '../js/i18n.js';
import { CATEGORIES, DIFFICULTY } from '../js/game.js';

const holes = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

test('every string exists in both languages, non-empty', () => {
  assert.deepEqual(Object.keys(STRINGS.fr).sort(), Object.keys(STRINGS.en).sort());
  for (const l of LANGS) for (const [k, v] of Object.entries(STRINGS[l])) assert.ok(v.trim(), `${l}.${k}`);
});

test('placeholders match between languages', () => {
  for (const k of Object.keys(STRINGS.en)) assert.deepEqual(holes(STRINGS.fr[k]), holes(STRINGS.en[k]), k);
});

test('every category and difficulty has a label', () => {
  for (const c of CATEGORIES) for (const l of LANGS) assert.ok(STRINGS[l]['cat.' + c.key], `${l} cat.${c.key}`);
  for (const d of Object.keys(DIFFICULTY)) for (const l of LANGS) assert.ok(STRINGS[l]['diff.' + d], `${l} diff.${d}`);
});

test('French punctuation has a no-break space before ? ! : ;', () => {
  for (const [k, v] of Object.entries(STRINGS.fr)) assert.ok(!/[^\u00a0\u202f][?!:;]/.test(v), k + ': ' + v);
});

test('t fills placeholders', () => {
  assert.equal(t('en', 'wait.title', { name: 'Ana' }), "You're in, Ana!");
  assert.equal(t('fr', 'wait.title', { name: 'Ana' }), 'Tu es dans la partie, Ana\u00a0!');
});

test('t picks singular or plural from count', () => {
  assert.equal(t('fr', 'reveal.gotIt', { count: 1, total: 3 }), '1 sur 3 a trouvé la bonne réponse');
  assert.equal(t('fr', 'reveal.gotIt', { count: 2, total: 3 }), '2 sur 3 ont trouvé la bonne réponse');
  assert.equal(t('en', 'reveal.gotIt', { count: 1, total: 3 }), '1 of 3 got it right');
});

test('t returns the key for an unknown string', () => {
  assert.equal(t('fr', 'no.such.key'), 'no.such.key');
});

test('pickLang', () => {
  assert.equal(pickLang('fr-CA'), 'fr');
  assert.equal(pickLang('fr'), 'fr');
  assert.equal(pickLang('en-GB'), 'en');
  assert.equal(pickLang('de-DE'), 'en');
  assert.equal(pickLang(undefined), 'en');
});

test('ordinal', () => {
  assert.deepEqual([1, 2, 3, 11, 23].map(n => ordinal('en', n)), ['1st', '2nd', '3rd', '11th', '23rd']);
  assert.deepEqual([1, 2, 11].map(n => ordinal('fr', n)), ['1er', '2e', '11e']);
});

test('fmt', () => {
  assert.equal(fmt('en', 1234), '1,234');
  assert.equal(fmt('fr', 1234), '1\u202f234');
});
