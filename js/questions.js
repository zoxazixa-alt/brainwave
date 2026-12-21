// Where questions come from: The Trivia API first, the built-in bank as backup.
// The host's browser remembers every question id it has used so games don't repeat.
import { BANK } from './bank.js';
import { CATEGORIES } from './game.js';

const API_BASE = 'https://the-trivia-api.com/v2/questions';
const MAX_API_CALLS = 3;
const API_TIMEOUT_MS = 5000;

export function apiUrl(difficulty, categories) {
  let url = `${API_BASE}?limit=50&difficulties=${difficulty}&types=text_choice`;
  if (categories.length && categories.length < CATEGORIES.length) url += '&categories=' + categories.join(',');
  return url;
}

export function normalizeApi(item) {
  if (!item || !item.id || !item.question?.text || !item.correctAnswer) return null;
  const wrong = (item.incorrectAnswers || []).filter(w => typeof w === 'string' && w.trim());
  if (wrong.length < 3) return null;
  const all = [item.correctAnswer, ...wrong.slice(0, 3)].map(a => String(a).trim().toLowerCase());
  if (new Set(all).size < 4) return null;
  return {
    id: 'tta-' + item.id,
    cat: item.category,
    difficulty: item.difficulty,
    text: item.question.text,
    correct: item.correctAnswer,
    wrong: wrong.slice(0, 3),
    fact: item.explanation || '',
  };
}

export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function toRound(raw, rng = Math.random) {
  const choices = shuffle([raw.correct, ...raw.wrong.slice(0, 3)], rng);
  return { id: raw.id, cat: raw.cat, text: raw.text, choices, answer: choices.indexOf(raw.correct), fact: raw.fact || '' };
}

export class SeenStore {
  constructor(storage = globalThis.localStorage, key = 'bw-seen-v1', cap = 20000) {
    this.storage = storage;
    this.key = key;
    this.cap = cap;
    this.list = [];
    try {
      const saved = JSON.parse(storage?.getItem(key) || '[]');
      if (Array.isArray(saved)) this.list = saved.slice(-cap);
    } catch { /* storage blocked or corrupt: start empty */ }
    this.set = new Set(this.list);
  }
  get size() { return this.set.size; }
  has(id) { return this.set.has(id); }
  add(id) {
    if (this.set.has(id)) return;
    this.list.push(id);
    this.set.add(id);
    while (this.list.length > this.cap) this.set.delete(this.list.shift());
    try { this.storage?.setItem(this.key, JSON.stringify(this.list)); } catch { /* keep in memory */ }
  }
}

// One API call; null on any failure, including no answer within timeoutMs.
async function fetchBatch(url, fetchImpl, timeoutMs) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const timedOut = new Promise(resolve => { timer = setTimeout(() => { ctrl?.abort(); resolve(null); }, timeoutMs); });
  const attempt = (async () => {
    const res = await fetchImpl(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  })().catch(() => null);
  try { return await Promise.race([attempt, timedOut]); } finally { clearTimeout(timer); }
}

function fromBank(difficulty, categories, seen, taken, need, rng) {
  const pool = BANK.filter(b => b.difficulty === difficulty && !taken.has(b.id));
  const inCats = b => categories.includes(b.cat);
  // Best first: chosen categories & unseen, then any category & unseen, then seen ones.
  const tiers = [
    pool.filter(b => inCats(b) && !seen.has(b.id)),
    pool.filter(b => !inCats(b) && !seen.has(b.id)),
    pool.filter(b => inCats(b) && seen.has(b.id)),
    pool.filter(b => !inCats(b) && seen.has(b.id)),
  ];
  const out = [];
  for (const tier of tiers) for (const b of shuffle(tier, rng)) if (out.length < need) out.push(b);
  return out;
}

export async function getQuestions({ difficulty, categories, count, seen, fetchImpl = globalThis.fetch?.bind(globalThis), rng = Math.random, timeoutMs = API_TIMEOUT_MS }) {
  const picked = [];
  const taken = new Set();
  const texts = new Set();
  let apiCount = 0;
  for (let call = 0; call < MAX_API_CALLS && picked.length < count; call++) {
    const batch = await fetchBatch(apiUrl(difficulty, categories), fetchImpl, timeoutMs);
    if (!batch) break;
    for (const item of batch) {
      const q = normalizeApi(item);
      if (!q || taken.has(q.id) || seen.has(q.id) || texts.has(q.text.toLowerCase())) continue;
      if (picked.length >= count) break;
      picked.push(q); taken.add(q.id); texts.add(q.text.toLowerCase()); apiCount++;
    }
  }
  if (picked.length < count) picked.push(...fromBank(difficulty, categories, seen, taken, count - picked.length, rng));
  const source = apiCount === 0 ? 'bank' : apiCount < picked.length ? 'mixed' : 'api';
  return { questions: picked.map(q => toRound(q, rng)), source };
}
