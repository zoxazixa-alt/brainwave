import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeApi, toRound, SeenStore, getQuestions, apiUrl, quizzUrl, normalizeQuizz, QUIZZ_CATS } from '../js/questions.js';
import { BANK } from '../js/bank.js';
import { BANK_FR } from '../js/bank-fr.js';
import { CATEGORIES } from '../js/game.js';

const API = JSON.parse(readFileSync(new URL('./fixtures/api-easy.json', import.meta.url)));
const ALL = CATEGORIES.map(c => c.key);
const QZ = JSON.parse(readFileSync(new URL('./fixtures/quizz-facile.json', import.meta.url)));
const quizzFetch = (urls = []) => async url => { urls.push(url); return { ok: true, status: 200, json: async () => structuredClone(QZ) }; };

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

// ---- French questions (QuizzAPI + translated built-ins) ----

test('quizzUrl asks for the whole list at one difficulty', () => {
  assert.equal(quizzUrl('easy'), 'https://quizzapi.jomoreschi.fr/api/v2/quiz?limit=1000&difficulty=facile');
  assert.equal(quizzUrl('medium'), 'https://quizzapi.jomoreschi.fr/api/v2/quiz?limit=1000&difficulty=normal');
  assert.equal(quizzUrl('hard'), 'https://quizzapi.jomoreschi.fr/api/v2/quiz?limit=1000&difficulty=difficile');
});

test('every QuizzAPI category maps to exactly one of ours', () => {
  const theirs = Object.values(QUIZZ_CATS).flat();
  assert.equal(new Set(theirs).size, theirs.length);
  assert.deepEqual(Object.keys(QUIZZ_CATS).sort(), [...ALL].sort());
  for (const c of new Set(QZ.quizzes.map(q => q.category))) assert.ok(theirs.includes(c), c);
  assert.deepEqual(QUIZZ_CATS.sport_and_leisure, ['sport', 'jeux_videos']);
  assert.deepEqual(QUIZZ_CATS.society_and_culture, ['actu_politique']);
});

// QuizzAPI publishes no licence, so the fixture is made-up questions in its shape, not a copy of its content.
test('the QuizzAPI fixture holds only made-up questions', () => {
  assert.ok(QZ.quizzes.length >= 50);
  for (const q of QZ.quizzes) assert.match(q.id, /^test-\d+$/, q.id);
  for (const c of new Set(Object.values(QUIZZ_CATS).flat())) assert.ok(QZ.quizzes.some(q => q.category === c), 'covers ' + c);
});

test('normalizeQuizz maps a French item', () => {
  const item = QZ.quizzes[0];
  const r = normalizeQuizz(item);
  assert.equal(r.id, 'qz-' + item.id);
  assert.equal(r.cat, 'film_and_tv');
  assert.equal(r.correct, item.answer.trim());
  assert.equal(r.wrong.length, 3);
  assert.equal(r.fact, '');
  assert.ok(ALL.includes(r.cat));
});

test('normalizeQuizz keeps a question mark on the same line as its last word', () => {
  const r = normalizeQuizz({ ...QZ.quizzes[0], question: '  Qui a peint « La Joconde » ?  ' });
  assert.equal(r.text, 'Qui a peint «\u00a0La Joconde\u00a0»\u00a0?');
});

test('normalizeQuizz rejects malformed items', () => {
  const ok = QZ.quizzes[0];
  assert.equal(normalizeQuizz({ ...ok, answer: undefined }), null);
  assert.equal(normalizeQuizz({ ...ok, answer: '  ' }), null);
  assert.equal(normalizeQuizz({ ...ok, badAnswers: ['A', 'B'] }), null);
  assert.equal(normalizeQuizz({ ...ok, badAnswers: ['Scar', ok.answer.toUpperCase(), 'Timon'] }), null);
  assert.equal(normalizeQuizz({ ...ok, category: 'astrologie' }), null);
  assert.equal(normalizeQuizz({ ...ok, question: '' }), null);
  assert.equal(normalizeQuizz(null), null);
});

test('French game uses QuizzAPI and the chosen categories', async () => {
  const urls = [];
  const r = await getQuestions({ difficulty: 'easy', categories: ['history', 'geography'], count: 3, seen: new SeenStore(memStorage()), fetchImpl: quizzFetch(urls), rng, lang: 'fr' });
  assert.deepEqual(urls, [quizzUrl('easy')]);
  assert.equal(r.source, 'api');
  assert.equal(r.questions.length, 3);
  for (const q of r.questions) {
    assert.ok(q.id.startsWith('qz-'), q.id);
    assert.ok(['history', 'geography'].includes(q.cat), q.cat);
  }
});

test('French game skips seen questions', async () => {
  const seen = new SeenStore(memStorage());
  const keep = QZ.quizzes.slice(0, 2).map(q => 'qz-' + q.id);
  for (const q of QZ.quizzes) if (!keep.includes('qz-' + q.id)) seen.add('qz-' + q.id);
  const r = await getQuestions({ difficulty: 'easy', categories: ALL, count: 10, seen, fetchImpl: quizzFetch(), rng, lang: 'fr' });
  assert.equal(r.source, 'mixed');
  assert.equal(r.questions.length, 10);
  assert.deepEqual(r.questions.filter(q => q.id.startsWith('qz-')).map(q => q.id).sort(), [...keep].sort());
  for (const q of r.questions) assert.ok(q.id.startsWith('qz-') || q.id.startsWith('bwfr-'), q.id);
});

test('French game reuses the questions seen longest ago once none are new', async () => {
  const seen = new SeenStore(memStorage());
  const api = QZ.quizzes.map(q => 'qz-' + q.id);
  for (const id of api) seen.add(id);
  for (const b of BANK_FR) seen.add(b.id);
  const r = await getQuestions({ difficulty: 'easy', categories: ALL, count: 10, seen, fetchImpl: quizzFetch(), rng, lang: 'fr' });
  assert.deepEqual(r.questions.map(q => q.id).sort(), api.slice(0, 10).sort());
});

test('a French room that has used every new question is not told the service is down', async () => {
  const seen = new SeenStore(memStorage());
  for (const q of QZ.quizzes) seen.add('qz-' + q.id);
  const r = await getQuestions({ difficulty: 'easy', categories: ['history'], count: 10, seen, fetchImpl: quizzFetch(), rng, lang: 'fr' });
  assert.equal(r.questions.length, 10);
  assert.equal(r.offline, false);
});

test('a room is told when its question service is down, in either language', async () => {
  const down = async () => { throw new TypeError('offline'); };
  const upEn = async () => ({ ok: true, status: 200, json: async () => API });
  for (const lang of ['en', 'fr']) {
    const r = await getQuestions({ difficulty: 'easy', categories: ALL, count: 5, seen: new SeenStore(memStorage()), fetchImpl: down, rng, lang });
    assert.equal(r.offline, true, lang);
  }
  const en = await getQuestions({ difficulty: 'easy', categories: ALL, count: 5, seen: new SeenStore(memStorage()), fetchImpl: upEn, rng });
  assert.equal(en.offline, false);
  const fr = await getQuestions({ difficulty: 'easy', categories: ALL, count: 5, seen: new SeenStore(memStorage()), fetchImpl: quizzFetch(), rng, lang: 'fr' });
  assert.equal(fr.offline, false);
});

test('French game falls back to French built-ins, never English', async () => {
  const r = await getQuestions({ difficulty: 'medium', categories: ALL, count: 10, seen: new SeenStore(memStorage()), fetchImpl: async () => { throw new TypeError('offline'); }, rng, lang: 'fr' });
  assert.equal(r.source, 'bank');
  assert.equal(r.questions.length, 10);
  for (const q of r.questions) assert.ok(q.id.startsWith('bwfr-'), q.id);
});

test('French game treats a non-JSON answer as down', async () => {
  const html = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } });
  const wrongShape = async () => ({ ok: true, status: 200, json: async () => ({ quizzes: 'nope' }) });
  const array = async () => ({ ok: true, status: 200, json: async () => [QZ.quizzes[0]] });
  for (const fetchImpl of [html, wrongShape, array]) {
    const r = await getQuestions({ difficulty: 'easy', categories: ALL, count: 5, seen: new SeenStore(memStorage()), fetchImpl, rng, lang: 'fr' });
    assert.equal(r.source, 'bank');
    for (const q of r.questions) assert.ok(q.id.startsWith('bwfr-'), q.id);
  }
});

test('English game is unchanged by the French branch', async () => {
  const urls = [];
  const fetchImpl = async url => { urls.push(url); return { ok: true, status: 200, json: async () => API }; };
  const r = await getQuestions({ difficulty: 'easy', categories: ALL, count: 5, seen: new SeenStore(memStorage()), fetchImpl, rng });
  assert.ok(urls[0].startsWith('https://the-trivia-api.com/'));
  for (const q of r.questions) assert.ok(q.id.startsWith('tta-'), q.id);
});

test('French built-ins mirror the English ones', () => {
  assert.equal(BANK_FR.length, BANK.length);
  BANK_FR.forEach((q, i) => {
    assert.equal(q.difficulty, BANK[i].difficulty, q.text);
    assert.equal(q.cat, BANK[i].cat, q.text);
    assert.notEqual(q.text, BANK[i].text);
    assert.ok(q.text.endsWith('\u00a0?'), q.text);
    assert.ok(q.id.startsWith('bwfr-'), q.id);
    assert.equal(q.wrong.length, 3, q.text);
    assert.equal(new Set([q.correct, ...q.wrong].map(a => a.toLowerCase())).size, 4, q.text);
    assert.ok(q.fact.trim(), 'fact for ' + q.text);
  });
  assert.equal(new Set(BANK_FR.map(q => q.id)).size, BANK_FR.length);
  assert.equal(new Set(BANK_FR.map(q => q.text)).size, BANK_FR.length);
});
