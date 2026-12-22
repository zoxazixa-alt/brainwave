// Where questions come from: The Trivia API (English) or QuizzAPI (French) first, and the
// built-in bank in the same language as backup. A French room never gets English questions.
// The host's browser remembers every question id it has used so games don't repeat.
import { BANK } from './bank.js';
import { BANK_FR } from './bank-fr.js';
import { CATEGORIES } from './game.js';
import { frenchPunctuation } from './i18n.js';

const API_BASE = 'https://the-trivia-api.com/v2/questions';
const MAX_API_CALLS = 3;
const API_TIMEOUT_MS = 5000;

export const QUIZZ_BASE = 'https://quizzapi.jomoreschi.fr/api/v2/quiz';
export const QUIZZ_DIFFICULTY = { easy: 'facile', medium: 'normal', hard: 'difficile' };
// Our category key -> QuizzAPI's categories. Video games count as Sport & Leisure.
export const QUIZZ_CATS = {
  general_knowledge: ['culture_generale'],
  history: ['histoire'],
  geography: ['geographie'],
  science: ['science'],
  arts_and_literature: ['art_litterature'],
  film_and_tv: ['tv_cinema'],
  music: ['musique'],
  sport_and_leisure: ['sport', 'jeux_videos'],
  food_and_drink: ['gastronomie'],
  society_and_culture: ['actu_politique'],
};
const FROM_QUIZZ_CAT = Object.fromEntries(Object.entries(QUIZZ_CATS).flatMap(([ours, theirs]) => theirs.map(t => [t, ours])));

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

export function quizzUrl(difficulty) {
  return `${QUIZZ_BASE}?limit=1000&difficulty=${QUIZZ_DIFFICULTY[difficulty]}`;
}

const frenchSpaces = s => frenchPunctuation(s.replace(/\s+/g, ' ').trim());

export function normalizeQuizz(item) {
  if (!item || !item.id || typeof item.question !== 'string' || typeof item.answer !== 'string') return null;
  const cat = FROM_QUIZZ_CAT[item.category];
  const text = frenchSpaces(item.question);
  const correct = item.answer.trim();
  if (!cat || !text || !correct) return null;
  const wrong = (Array.isArray(item.badAnswers) ? item.badAnswers : [])
    .filter(w => typeof w === 'string' && w.trim()).map(w => w.trim()).slice(0, 3);
  if (wrong.length < 3) return null;
  if (new Set([correct, ...wrong].map(a => a.toLowerCase())).size < 4) return null;
  return { id: 'qz-' + item.id, cat, difficulty: item.difficulty, text, correct, wrong, fact: '' };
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

// One API call: the parsed JSON, or null on any failure, including no answer within timeoutMs.
// Callers check the shape they expect.
async function fetchBatch(url, fetchImpl, timeoutMs) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const timedOut = new Promise(resolve => { timer = setTimeout(() => { ctrl?.abort(); resolve(null); }, timeoutMs); });
  const attempt = (async () => {
    const res = await fetchImpl(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (!res.ok) return null;
    return await res.json();
  })().catch(() => null);
  try { return await Promise.race([attempt, timedOut]); } finally { clearTimeout(timer); }
}

function fromBank(bank, difficulty, categories, seen, taken, need, rng) {
  const pool = bank.filter(b => b.difficulty === difficulty && !taken.has(b.id));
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

export async function getQuestions({ difficulty, categories, count, seen, fetchImpl = globalThis.fetch?.bind(globalThis), rng = Math.random, timeoutMs = API_TIMEOUT_MS, lang = 'en' }) {
  if (lang === 'fr') return getFrench({ difficulty, categories, count, seen, fetchImpl, rng, timeoutMs });
  const picked = [];
  const taken = new Set();
  const texts = new Set();
  let apiCount = 0;
  let online = false;
  for (let call = 0; call < MAX_API_CALLS && picked.length < count; call++) {
    const batch = await fetchBatch(apiUrl(difficulty, categories), fetchImpl, timeoutMs);
    if (!Array.isArray(batch)) break;
    online = true;
    for (const item of batch) {
      const q = normalizeApi(item);
      if (!q || taken.has(q.id) || seen.has(q.id) || texts.has(q.text.toLowerCase())) continue;
      if (picked.length >= count) break;
      picked.push(q); taken.add(q.id); texts.add(q.text.toLowerCase()); apiCount++;
    }
  }
  if (picked.length < count) picked.push(...fromBank(BANK, difficulty, categories, seen, taken, count - picked.length, rng));
  return finish(picked, apiCount, rng, !online);
}

// The place of each seen id, oldest first: SeenStore keeps ids in the order they were asked.
function seenAge(seen) {
  const order = new Map((seen.list ?? []).map((id, i) => [id, i]));
  return id => order.get(id) ?? Infinity;
}

// QuizzAPI has about 1,200 questions, so one call fetches every question at this difficulty.
// A room that plays often can use them all up (a one-category round in a few games).
async function getFrench({ difficulty, categories, count, seen, fetchImpl, rng, timeoutMs }) {
  const data = await fetchBatch(quizzUrl(difficulty), fetchImpl, timeoutMs);
  const online = Array.isArray(data?.quizzes);
  const inCats = q => categories.includes(q.cat);
  const fresh = q => !seen.has(q.id);
  const api = shuffle(online ? data.quizzes : [], rng).map(normalizeQuizz).filter(q => q && inCats(q));
  const bank = shuffle(BANK_FR.filter(b => b.difficulty === difficulty), rng);
  const age = seenAge(seen);
  // New questions first: QuizzAPI's in the chosen categories, then built-ins in them, then other
  // built-ins. Once the room has seen them all, the ones it saw longest ago, chosen categories first.
  const again = [...api, ...bank].filter(q => !fresh(q)).sort((a, b) => (inCats(b) - inCats(a)) || (age(a.id) - age(b.id)));
  const tiers = [api.filter(fresh), bank.filter(q => inCats(q) && fresh(q)), bank.filter(q => !inCats(q) && fresh(q)), again];
  const picked = [];
  const taken = new Set();
  const texts = new Set();
  for (const tier of tiers) {
    for (const q of tier) {
      if (picked.length >= count) break;
      const text = q.text.toLowerCase();
      if (taken.has(q.id) || texts.has(text)) continue;
      picked.push(q); taken.add(q.id); texts.add(text);
    }
  }
  return finish(picked, picked.filter(q => q.id.startsWith('qz-')).length, rng, !online);
}

// offline: the question service could not be reached, as opposed to having no new questions left.
function finish(picked, apiCount, rng, offline) {
  const source = apiCount === 0 ? 'bank' : apiCount < picked.length ? 'mixed' : 'api';
  return { questions: picked.map(q => toRound(q, rng)), source, offline };
}
