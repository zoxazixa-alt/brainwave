import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeApi, toRound, SeenStore, getQuestions, apiUrl } from '../js/questions.js';
import { BANK } from '../js/bank.js';
import { CATEGORIES } from '../js/game.js';

const API = JSON.parse(readFileSync(new URL('./fixtures/api-easy.json', import.meta.url)));
const ALL = CATEGORIES.map(c => c.key);

function memStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
function okFetch(items) {
  const calls = [];
  const f = async url => { calls.push(url); return { ok: true, status: 200, json: async () => items }; };
  f.calls = calls;
  return f;
}
let seed = 1;
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('apiUrl builds the documented query', () => {
  assert.equal(apiUrl('hard', ALL), 'https://the-trivia-api.com/v2/questions?limit=50&difficulties=hard&types=text_choice');
  assert.equal(apiUrl('easy', ['music', 'science']), 'https://the-trivia-api.com/v2/questions?limit=50&difficulties=easy&types=text_choice&categories=music,science');
});

test('normalizeApi maps a real API item', () => {
  const n = normalizeApi(API[0]);
  assert.equal(n.id, 'tta-' + API[0].id);
  assert.equal(n.cat, API[0].category);
  assert.equal(n.difficulty, 'easy');
  assert.equal(n.text, API[0].question.text);
  assert.equal(n.correct, API[0].correctAnswer);
  assert.deepEqual(n.wrong, API[0].incorrectAnswers.slice(0, 3));
  assert.equal(n.fact, API[0].explanation);
});

test('normalizeApi rejects malformed items', () => {
  assert.equal(normalizeApi({ id: 'x', question: { text: 'Q?' }, correctAnswer: 'A', incorrectAnswers: ['B'] }), null);
  assert.equal(normalizeApi(null), null);
});

test('toRound shuffles four unique choices with the right answer index', () => {
  for (const raw of [normalizeApi(API[1]), BANK[0], BANK[60]]) {
    const r = toRound(raw, rng);
    assert.equal(r.choices.length, 4);
    assert.equal(new Set(r.choices).size, 4);
    assert.equal(r.choices[r.answer], raw.correct);
    assert.equal(r.id, raw.id);
  }
});

test('SeenStore persists across instances and caps its size', () => {
  const s = memStorage();
  const a = new SeenStore(s, 'k', 3);
  a.add('1'); a.add('2'); a.add('3'); a.add('4');
  const b = new SeenStore(s, 'k', 3);
  assert.equal(b.has('4'), true);
  assert.equal(b.has('1'), false);
  assert.equal(b.size, 3);
});

test('SeenStore survives storage that throws or is missing', () => {
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const s = new SeenStore(bad);
  s.add('x');
  assert.equal(s.has('x'), true);
  const none = new SeenStore(undefined);
  none.add('y');
  assert.equal(none.has('y'), true);
});

test('getQuestions skips questions already seen', async () => {
  const seen = new SeenStore(memStorage());
  for (const item of API.slice(0, 10)) seen.add('tta-' + item.id);
  const r = await getQuestions({ difficulty: 'easy', categories: ALL, count: 10, seen, fetchImpl: okFetch(API), rng });
  assert.equal(r.source, 'api');
  assert.equal(r.questions.length, 10);
  for (const q of r.questions) assert.equal(seen.has(q.id), false);
  assert.equal(new Set(r.questions.map(q => q.id)).size, 10);
});

test('getQuestions falls back to the bank when the network fails', async () => {
  const r = await getQuestions({ difficulty: 'hard', categories: ALL, count: 15, seen: new SeenStore(memStorage()), fetchImpl: async () => { throw new TypeError('offline'); }, rng });
  assert.equal(r.source, 'bank');
  assert.equal(r.questions.length, 15);
  const ids = new Set(BANK.filter(b => b.difficulty === 'hard').map(b => b.id));
  for (const q of r.questions) assert.ok(ids.has(q.id));
});

test('getQuestions falls back to the bank on a 429', async () => {
  const f = async () => ({ ok: false, status: 429, json: async () => ({}) });
  const r = await getQuestions({ difficulty: 'medium', categories: ALL, count: 10, seen: new SeenStore(memStorage()), fetchImpl: f, rng });
  assert.equal(r.source, 'bank');
  assert.equal(r.questions.length, 10);
});

test('getQuestions tops up a short API answer from the bank', async () => {
  const r = await getQuestions({ difficulty: 'easy', categories: ALL, count: 10, seen: new SeenStore(memStorage()), fetchImpl: okFetch(API.slice(0, 4)), rng });
  assert.equal(r.source, 'mixed');
  assert.equal(r.questions.length, 10);
});

test('getQuestions still fills a game when every bank question is seen', async () => {
  const seen = new SeenStore(memStorage());
  for (const b of BANK) seen.add(b.id);
  const r = await getQuestions({ difficulty: 'easy', categories: ['music'], count: 20, seen, fetchImpl: async () => { throw new Error('x'); }, rng });
  assert.equal(r.questions.length, 20);
  assert.equal(new Set(r.questions.map(q => q.id)).size, 20);
});

test('getQuestions makes at most 3 API calls', async () => {
  const seen = new SeenStore(memStorage());
  for (const item of API) seen.add('tta-' + item.id);
  const f = okFetch(API);
  await getQuestions({ difficulty: 'easy', categories: ALL, count: 10, seen, fetchImpl: f, rng });
  assert.equal(f.calls.length, 3);
});

test('bank integrity', () => {
  const ids = new Set();
  const keys = new Set(ALL);
  for (const b of BANK) {
    assert.ok(!ids.has(b.id), 'duplicate id ' + b.id); ids.add(b.id);
    assert.match(b.id, /^bw-\d+$/);
    assert.ok(keys.has(b.cat), 'bad category ' + b.id);
    assert.ok(['easy', 'medium', 'hard'].includes(b.difficulty), b.id);
    assert.ok(b.text.endsWith('?') || b.text.endsWith('.'), 'text punctuation ' + b.id);
    assert.equal(b.wrong.length, 3, b.id);
    const all = [b.correct, ...b.wrong].map(s => s.toLowerCase().trim());
    assert.equal(new Set(all).size, 4, 'duplicate choice ' + b.id);
  }
  for (const d of ['easy', 'medium', 'hard']) assert.ok(BANK.filter(b => b.difficulty === d).length >= 45, d);
  assert.equal(new Set(BANK.map(b => b.text.toLowerCase())).size, BANK.length, 'duplicate question text');
});

test('getQuestions gives up on a hanging API and uses the bank', { timeout: 3000 }, async () => {
  const never = () => new Promise(() => {});
  const t0 = Date.now();
  const r = await getQuestions({ difficulty: 'easy', categories: ALL, count: 10, seen: new SeenStore(memStorage()), fetchImpl: never, rng, timeoutMs: 100 });
  assert.equal(r.source, 'bank');
  assert.equal(r.questions.length, 10);
  assert.ok(Date.now() - t0 < 1000);
});

test('normalizeApi rejects items whose answers repeat', () => {
  const item = { ...API[0], incorrectAnswers: [API[0].correctAnswer.toUpperCase(), 'B', 'C'] };
  assert.equal(normalizeApi(item), null);
});

test('bank: the Chopin question offers no arguably-true wrong answer', () => {
  const q = BANK.find(b => b.text.includes('Chopin'));
  assert.ok(!q.wrong.includes('French'));
});

test('bank: no question asks for an opinion', () => {
  for (const q of BANK) assert.ok(!/most (spectacular|beautiful|famous|popular)/i.test(q.text), q.text);
});

test('bank: the Moon landing date is unambiguous across time zones', () => {
  const q = BANK.find(b => b.text.includes('walk on the Moon'));
  assert.match(q.fact, /UTC/);
});

test('bank: the Kazakhstan question explains the Nur-Sultan years', () => {
  const q = BANK.find(b => b.text.includes('Kazakhstan'));
  assert.match(q.fact, /Nur-Sultan/);
});

test('bank: the Thimphu fact says how traffic is directed', () => {
  const q = BANK.find(b => b.text.includes('Bhutan'));
  assert.match(q.fact, /by hand/);
});
