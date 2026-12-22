import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTY, CATEGORIES, makeCode, scoreAnswer, Game } from '../js/game.js';

const Q = (n = 1, answer = 2) => ({ id: 'q' + n, cat: 'science', text: 'Question ' + n + '?', choices: ['A', 'B', 'C', 'D'], answer, fact: 'Fact ' + n });

function clockGame(opts = {}) {
  const clock = { t: 1_000_000 };
  const g = new Game({ difficulty: 'easy', length: 10, categories: CATEGORIES.map(c => c.key), now: () => clock.t, ...opts });
  return { g, clock };
}

test('difficulty table matches the spec', () => {
  assert.deepEqual(DIFFICULTY.easy, { ms: 20000, mult: 1, label: 'Easy' });
  assert.deepEqual(DIFFICULTY.medium, { ms: 15000, mult: 1.5, label: 'Medium' });
  assert.deepEqual(DIFFICULTY.hard, { ms: 12000, mult: 2, label: 'Hard' });
  assert.equal(CATEGORIES.length, 10);
  assert.ok(CATEGORIES.find(c => c.key === 'sport_and_leisure' && c.label === 'Sport & Leisure'));
});

test('scoreAnswer: instant correct on easy is 1000', () => {
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 0, durationMs: 20000, difficulty: 'easy', streak: 1 }), 1000);
});

test('scoreAnswer: correct on hard at half time is 1500', () => {
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 6000, durationMs: 12000, difficulty: 'hard', streak: 1 }), 1500);
});

test('scoreAnswer: medium instant with streak 3 is 1700', () => {
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 0, durationMs: 15000, difficulty: 'medium', streak: 3 }), 1700);
});

test('scoreAnswer: wrong is 0', () => {
  assert.equal(scoreAnswer({ correct: false, elapsedMs: 0, durationMs: 15000, difficulty: 'medium', streak: 0 }), 0);
});

test('scoreAnswer: streak bonus caps at 300 and late answers get the 500 base', () => {
  assert.equal(scoreAnswer({ correct: true, elapsedMs: 20500, durationMs: 20000, difficulty: 'easy', streak: 10 }), 800);
});

test('makeCode gives 4 unambiguous capitals', () => {
  for (let i = 0; i < 200; i++) assert.match(makeCode(), /^[A-HJ-NP-Z]{4}$/);
  assert.equal(makeCode(() => 0), 'AAAA');
});

test('duplicate names get a number', () => {
  const { g } = clockGame();
  g.addPlayer('a', 'Sam');
  assert.equal(g.addPlayer('b', 'Sam').name, 'Sam 2');
  assert.equal(g.addPlayer('c', 'sam').name, 'sam 3');
});

test('blank or long names are cleaned up', () => {
  const { g } = clockGame();
  assert.equal(g.addPlayer('a', '   ').name, 'Player');
  assert.equal(g.addPlayer('b', 'x'.repeat(40)).name.length, 16);
});

test('players get distinct colors', () => {
  const { g } = clockGame();
  const a = g.addPlayer('a', 'A'), b = g.addPlayer('b', 'B');
  assert.notEqual(a.color, b.color);
  assert.match(a.color, /^#[0-9a-f]{6}$/i);
});

test('reconnecting with the same key keeps score and name', () => {
  const { g, clock } = clockGame();
  g.addPlayer('a', 'Ada');
  g.startQuestion(Q());
  g.submitAnswer('a', 2);
  g.reveal();
  g.setConnected('a', false);
  const again = g.addPlayer('a', 'Someone else');
  assert.equal(again.name, 'Ada');
  assert.equal(again.score, 1000);
  assert.equal(again.connected, true);
  assert.equal(g.standings().length, 1);
});

test('only the first answer counts', () => {
  const { g } = clockGame();
  g.addPlayer('a', 'Ada');
  g.startQuestion(Q());
  assert.equal(g.submitAnswer('a', 1), true);
  assert.equal(g.submitAnswer('a', 2), false);
  assert.equal(g.reveal().results.a.choice, 1);
});

test('answers after time runs out are refused', () => {
  const { g, clock } = clockGame();
  g.addPlayer('a', 'Ada');
  g.startQuestion(Q());
  clock.t += 20000 + 501;
  assert.equal(g.submitAnswer('a', 2), false);
});

test('answers outside the question phase or from strangers are refused', () => {
  const { g } = clockGame();
  g.addPlayer('a', 'Ada');
  assert.equal(g.submitAnswer('a', 2), false);
  g.startQuestion(Q());
  assert.equal(g.submitAnswer('zzz', 2), false);
  assert.equal(g.submitAnswer('a', 7), false);
});

test('reveal counts choices, scores, and resets streaks', () => {
  const { g, clock } = clockGame();
  g.addPlayer('a', 'Ada'); g.addPlayer('b', 'Ben'); g.addPlayer('c', 'Cy');
  g.startQuestion(Q(1, 2));
  g.submitAnswer('a', 2);
  clock.t += 10000;
  g.submitAnswer('b', 0);
  const r = g.reveal();
  assert.equal(g.phase, 'reveal');
  assert.deepEqual(r.counts, [1, 0, 1, 0]);
  assert.equal(r.answer, 2);
  assert.equal(r.fact, 'Fact 1');
  assert.deepEqual(r.results.a, { choice: 2, correct: true, points: 1000, streak: 1 });
  assert.deepEqual(r.results.b, { choice: 0, correct: false, points: 0, streak: 0 });
  assert.deepEqual(r.results.c, { choice: null, correct: false, points: 0, streak: 0 });
  // second question: Ada keeps her streak, earns the bonus
  g.startQuestion(Q(2, 0));
  g.submitAnswer('a', 0);
  assert.equal(g.reveal().results.a.points, 1100);
  assert.equal(g.standings()[0].score, 2100);
});

test('allAnswered ignores disconnected players', () => {
  const { g } = clockGame();
  g.addPlayer('a', 'Ada'); g.addPlayer('b', 'Ben');
  g.startQuestion(Q());
  g.submitAnswer('a', 1);
  assert.equal(g.allAnswered(), false);
  g.setConnected('b', false);
  assert.equal(g.allAnswered(), true);
});

test('standings share ranks on ties', () => {
  const { g } = clockGame();
  g.addPlayer('a', 'Ada'); g.addPlayer('b', 'Ben'); g.addPlayer('c', 'Cy');
  g.startQuestion(Q());
  g.submitAnswer('a', 2); g.submitAnswer('b', 2);
  g.reveal();
  const s = g.standings();
  assert.deepEqual(s.map(p => p.rank), [1, 1, 3]);
  assert.equal(s[2].key, 'c');
});

test('snapshot during a question never contains the answer', () => {
  const { g, clock } = clockGame();
  g.addPlayer('a', 'Ada');
  g.startQuestion(Q());
  clock.t += 5000;
  const s = g.snapshotFor('a');
  assert.equal(s.phase, 'question');
  assert.equal(s.index, 1);
  assert.equal(s.total, 10);
  assert.equal(s.q.text, 'Question 1?');
  assert.equal(s.q.remainingMs, 15000);
  assert.equal(s.reveal, null);
  assert.equal(JSON.stringify(s).includes('"answer"'), false);
  assert.equal(JSON.stringify(s).includes('Fact 1'), false);
});

test('snapshot after reveal tells the player their own result', () => {
  const { g } = clockGame();
  g.addPlayer('a', 'Ada');
  g.startQuestion(Q());
  g.submitAnswer('a', 2);
  assert.equal(g.snapshotFor('a').you.answered, true);
  assert.equal(g.snapshotFor('a').you.choice, 2);
  g.reveal();
  const s = g.snapshotFor('a');
  assert.equal(s.reveal.answer, 2);
  assert.equal(s.you.lastResult.points, 1000);
});

test('isLastQuestion, finish and replay', () => {
  const { g } = clockGame({ length: 2 });
  g.addPlayer('a', 'Ada');
  g.startQuestion(Q(1)); g.submitAnswer('a', 2); g.reveal(); g.showLeaderboard();
  assert.equal(g.phase, 'leaderboard');
  assert.equal(g.isLastQuestion(), false);
  g.startQuestion(Q(2)); g.reveal();
  assert.equal(g.isLastQuestion(), true);
  g.finish();
  assert.equal(g.phase, 'final');
  g.resetForReplay();
  assert.equal(g.phase, 'lobby');
  assert.equal(g.index, 0);
  assert.equal(g.standings()[0].score, 0);
  assert.equal(g.standings()[0].name, 'Ada');
});

test('removePlayer drops them from standings', () => {
  const { g } = clockGame();
  g.addPlayer('a', 'Ada'); g.addPlayer('b', 'Ben');
  g.removePlayer('a');
  assert.deepEqual(g.standings().map(p => p.key), ['b']);
});

test('configure changes settings only in the lobby', () => {
  const { g } = clockGame();
  g.configure({ difficulty: 'hard', length: 15, categories: ['music'] });
  assert.equal(g.difficulty, 'hard');
  assert.equal(g.length, 15);
  assert.deepEqual(g.categories, ['music']);
  g.addPlayer('a', 'Ada');
  g.startQuestion(Q());
  assert.equal(g.snapshotFor('a').q.durationMs, 12000);
  assert.throws(() => g.configure({ difficulty: 'easy' }));
});

test('prepare puts the room into a starting countdown', () => {
  const { g } = clockGame();
  g.addPlayer('a', 'Ada');
  g.prepare();
  assert.equal(g.phase, 'starting');
  assert.equal(g.snapshotFor('a').phase, 'starting');
  assert.equal(g.snapshotFor('a').q, null);
  assert.throws(() => g.configure({ difficulty: 'hard' }));
});

test('rename keeps color and score and avoids duplicates', () => {
  const { g } = clockGame();
  const a = g.addPlayer('a', 'Ada');
  g.addPlayer('b', 'Ben');
  assert.equal(g.rename('a', 'Ben').name, 'Ben 2');
  assert.equal(g.rename('a', 'Ada').name, 'Ada');
  assert.equal(g.standings().find(p => p.key === 'a').color, a.color);
  assert.equal(g.rename('zzz', 'X'), null);
});

test('snapshots never carry other players\' secret keys', () => {
  const { g } = clockGame();
  g.addPlayer('secret-key-of-ada', 'Ada');
  g.addPlayer('secret-key-of-ben', 'Ben');
  g.startQuestion(Q(1));
  const s = g.snapshotFor('secret-key-of-ben');
  assert.ok(!JSON.stringify(s).includes('secret-key-of-ada'), 'Ada\'s key must not reach Ben');
  assert.deepEqual(s.players.map(p => p.name).sort(), ['Ada', 'Ben']);
  assert.ok(s.players.every(p => typeof p.id === 'string' && p.id && !('key' in p)));
  assert.equal(s.you.id, s.players.find(p => p.name === 'Ben').id);
});

test('public ids are stable, unique and map back to the key on the host', () => {
  const { g } = clockGame();
  const a = g.addPlayer('ka', 'Ada');
  const b = g.addPlayer('kb', 'Ben');
  assert.notEqual(a.id, b.id);
  assert.equal(g.addPlayer('ka', 'Ada').id, a.id, 'a reconnect keeps the id');
  assert.equal(g.keyOf(a.id), 'ka');
  assert.equal(g.keyOf('nope'), null);
});

test('a room remembers its question language', () => {
  const g = new Game();
  assert.equal(g.snapshotFor('nobody').lang, 'en');
  g.configure({ lang: 'fr' });
  assert.equal(g.lang, 'fr');
  assert.equal(g.snapshotFor('nobody').lang, 'fr');
  g.configure({ difficulty: 'hard' });
  assert.equal(g.lang, 'fr');
  assert.throws(() => g.configure({ lang: 'de' }), /Unknown language/);
  assert.equal(new Game({ lang: 'fr' }).lang, 'fr');
});
