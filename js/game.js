// Brainwave game engine: pure state, no DOM, no network.
// The host's browser owns one Game and sends each phone snapshotFor(key).

export const DIFFICULTY = {
  easy: { ms: 20000, mult: 1, label: 'Easy' },
  medium: { ms: 15000, mult: 1.5, label: 'Medium' },
  hard: { ms: 12000, mult: 2, label: 'Hard' },
};

export const CATEGORIES = [
  { key: 'general_knowledge', label: 'General Knowledge' },
  { key: 'history', label: 'History' },
  { key: 'geography', label: 'Geography' },
  { key: 'science', label: 'Science' },
  { key: 'arts_and_literature', label: 'Arts & Literature' },
  { key: 'film_and_tv', label: 'Film & TV' },
  { key: 'music', label: 'Music' },
  { key: 'sport_and_leisure', label: 'Sport & Leisure' },
  { key: 'food_and_drink', label: 'Food & Drink' },
  { key: 'society_and_culture', label: 'Society & Culture' },
];

export const LENGTHS = [10, 15, 20];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PALETTE = ['#ff6b5b', '#18c5b5', '#ffc93c', '#8b6cff', '#ff8fd1', '#4cc9f0', '#9be564', '#ff9f45', '#c792ea', '#f25f8f'];
const GRACE_MS = 500;

export function makeCode(rng = Math.random) {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length) % CODE_ALPHABET.length];
  return s;
}

export function scoreAnswer({ correct, elapsedMs, durationMs, difficulty, streak }) {
  if (!correct) return 0;
  const speed = Math.max(0, 1 - elapsedMs / durationMs);
  const bonus = Math.min(300, 100 * Math.max(0, streak - 1));
  return Math.round((500 + 500 * speed) * DIFFICULTY[difficulty].mult) + bonus;
}

// Languages a room can ask its questions in.
export const QUESTION_LANGS = ['en', 'fr'];

export function cleanName(name) {
  const s = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();
  return s || 'Player';
}

export class Game {
  constructor({ difficulty = 'medium', length = 10, categories = CATEGORIES.map(c => c.key), lang = 'en', now = () => Date.now() } = {}) {
    this.now = now;
    this.players = new Map();
    this.colorIndex = 0;
    this.idSeq = 0;
    this.phase = 'lobby';
    this.index = 0;
    this.q = null;
    this.answers = new Map();
    this.lastReveal = null;
    this.configure({ difficulty, length, categories, lang }, true);
  }

  configure({ difficulty = this.difficulty, length = this.length, categories = this.categories, lang = this.lang }, force = false) {
    if (!force && this.phase !== 'lobby' && this.phase !== 'final') throw new Error('Settings can only change between games');
    if (!DIFFICULTY[difficulty]) throw new Error('Unknown difficulty');
    if (!QUESTION_LANGS.includes(lang)) throw new Error('Unknown language');
    this.lang = lang;
    this.difficulty = difficulty;
    this.length = length;
    this.categories = [...categories];
  }

  get durationMs() { return DIFFICULTY[this.difficulty].ms; }

  addPlayer(key, name) {
    const existing = this.players.get(key);
    if (existing) { existing.connected = true; return { ...existing }; }
    // key is the player's secret (only they and the host know it); id is what everyone sees.
    const p = { key, id: 'p' + ++this.idSeq, name: this.uniqueName(name), color: PALETTE[this.colorIndex++ % PALETTE.length], score: 0, streak: 0, last: 0, connected: true };
    this.players.set(key, p);
    return { ...p };
  }

  uniqueName(name, exceptKey = null) {
    const base = cleanName(name);
    const taken = new Set([...this.players.values()].filter(p => p.key !== exceptKey).map(p => p.name.toLowerCase()));
    let finalName = base;
    for (let n = 2; taken.has(finalName.toLowerCase()); n++) finalName = `${base} ${n}`;
    return finalName;
  }

  rename(key, name) {
    const p = this.players.get(key);
    if (!p) return null;
    p.name = this.uniqueName(name, key);
    return { ...p };
  }

  hasPlayer(key) { return this.players.has(key); }
  keyOf(id) {
    for (const p of this.players.values()) if (p.id === id) return p.key;
    return null;
  }
  removePlayer(key) { this.players.delete(key); this.answers.delete(key); }
  setConnected(key, connected) { const p = this.players.get(key); if (p) p.connected = connected; }

  startQuestion(q) {
    this.q = q;
    this.index++;
    this.startedAt = this.now();
    this.answers = new Map();
    this.lastReveal = null;
    this.phase = 'question';
  }

  elapsed() { return this.now() - this.startedAt; }
  remainingMs() { return Math.max(0, this.durationMs - this.elapsed()); }

  submitAnswer(key, choice) {
    if (this.phase !== 'question' || !this.players.has(key) || this.answers.has(key)) return false;
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) return false;
    const elapsed = this.elapsed();
    if (elapsed > this.durationMs + GRACE_MS) return false;
    this.answers.set(key, { choice, elapsed });
    return true;
  }

  answeredCount() { return this.answers.size; }

  allAnswered() {
    const live = [...this.players.values()].filter(p => p.connected);
    return live.length > 0 && live.every(p => this.answers.has(p.key));
  }

  reveal() {
    const counts = [0, 0, 0, 0];
    const results = {};
    for (const p of this.players.values()) {
      const a = this.answers.get(p.key);
      if (a) counts[a.choice]++;
      const correct = !!a && a.choice === this.q.answer;
      p.streak = correct ? p.streak + 1 : 0;
      const points = scoreAnswer({ correct, elapsedMs: a ? a.elapsed : this.durationMs, durationMs: this.durationMs, difficulty: this.difficulty, streak: p.streak });
      p.score += points;
      p.last = points;
      results[p.key] = { choice: a ? a.choice : null, correct, points, streak: p.streak };
    }
    this.lastReveal = { answer: this.q.answer, counts, fact: this.q.fact || '', results };
    this.phase = 'reveal';
    return this.lastReveal;
  }

  prepare() { this.phase = 'starting'; }
  showLeaderboard() { this.phase = 'leaderboard'; }
  finish() { this.phase = 'final'; }
  isLastQuestion() { return this.index >= this.length; }

  standings() {
    const list = [...this.players.values()].sort((a, b) => b.score - a.score);
    let rank = 0;
    return list.map((p, i) => {
      if (i === 0 || p.score !== list[i - 1].score) rank = i + 1;
      return { key: p.key, id: p.id, name: p.name, color: p.color, score: p.score, last: p.last, streak: p.streak, rank, connected: p.connected };
    });
  }

  snapshotFor(key) {
    const ranked = this.standings();
    const me = ranked.find(p => p.key === key) || null;
    const players = ranked.map(({ key: _secret, ...pub }) => pub); // never send anyone's key
    const inQ = this.phase === 'question';
    const showQ = inQ || this.phase === 'reveal';
    const mine = this.answers.get(key);
    return {
      phase: this.phase,
      index: this.index,
      total: this.length,
      difficulty: this.difficulty,
      categories: this.categories,
      lang: this.lang,
      players,
      answeredCount: inQ ? this.answers.size : 0,
      q: showQ && this.q ? {
        cat: this.q.cat, text: this.q.text, choices: [...this.q.choices],
        durationMs: this.durationMs, remainingMs: inQ ? this.remainingMs() : 0,
      } : null,
      reveal: this.phase === 'reveal' && this.lastReveal
        ? { answer: this.lastReveal.answer, counts: [...this.lastReveal.counts], fact: this.lastReveal.fact }
        : null,
      you: {
        id: me?.id ?? null, name: me?.name ?? null, color: me?.color ?? null, score: me?.score ?? 0, rank: me?.rank ?? null,
        answered: !!mine && (inQ || this.phase === 'reveal'), choice: mine ? mine.choice : null,
        lastResult: (this.phase === 'reveal' || this.phase === 'leaderboard') && this.lastReveal ? this.lastReveal.results[key] ?? null : null,
      },
    };
  }

  resetForReplay() {
    for (const p of this.players.values()) { p.score = 0; p.streak = 0; p.last = 0; }
    this.index = 0;
    this.q = null;
    this.answers = new Map();
    this.lastReveal = null;
    this.phase = 'lobby';
  }
}
