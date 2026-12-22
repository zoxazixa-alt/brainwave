# Brainwave in French Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every screen in English or French (chosen per phone), and French rooms that ask French questions from QuizzAPI with a translated built-in backup.

**Architecture:** A new `js/i18n.js` holds every interface string in both languages and the number/ordinal formats; `index.html` marks its text with `data-i18n` keys and `app.js` renders through `t(lang, key, vars)`. The room's question language is a game setting (`Game.lang`, sent in snapshots). `getQuestions` gains a `lang` branch that reads QuizzAPI's whole list for one difficulty and tops up from `js/bank-fr.js`.

**Tech Stack:** Plain HTML/CSS/ES modules as today; `node:test`; Playwright end-to-end with the local PeerJS server.

**Spec:** `docs/2026-12-22-brainwave-french-design.md`

## Global Constraints

- Free and keyless: no new services beyond QuizzAPI `https://quizzapi.jomoreschi.fr/api/v2/quiz`; still a static site on GitHub Pages; no build step.
- A French room never gets English questions; a French screen never shows English text (category chips, toasts, errors, aria-labels, title included).
- Screen language is per phone: default `fr` when `navigator.language` starts with `fr`, else `en`; switch stored in localStorage `bw-lang`.
- Question language is per room: lobby setting `qlang` (`'en' | 'fr'`), default = host's screen language, saved in `bw-settings`.
- French copy uses informal "tu", French typography: a no-break space (U+00A0) before `? ! : ;` and inside « », numbers as `fr-FR` (`1 234` with U+202F), ordinals `1er`, `2e`.
- Language names are written in their own language everywhere: "English", "Français".
- Existing English behaviour, copy and tests stay as they are.

## Review Focus

1. A phone switches EN/FR in the middle of a question: the screen re-renders in the new language, the picked tile stays picked and the timer keeps running. → Task 3 test `language switch mid-question keeps the pick`.
2. The host changes the question language after players have joined: their waiting screens update, and the choice survives a host reload. → Task 3 test `waiting screens follow the host's question language`.
3. QuizzAPI answers with HTML or the wrong JSON shape (its `/v1` path returns an HTML page): treated as down, French built-ins used. → Task 2 test `French game treats a non-JSON answer as down`.
4. French text is longer: on a 360 px phone no French screen may scroll sideways. → Task 3 test `no French screen overflows a 360px phone`.
5. French numbers and ranks on the leaderboard and podium: `1er`, `2e`, `1 234`. → Task 1 tests `ordinal` and `fmt`.

---

### Task 1: Translation module

**Files:**
- Create: `js/i18n.js`
- Test: `tests/i18n.test.js`

**Interfaces:**
- Consumes: `CATEGORIES`, `DIFFICULTY` from `js/game.js` (keys only).
- Produces:
  - `LANGS = ['en', 'fr']`
  - `STRINGS: { en: Record<string,string>, fr: Record<string,string> }`: flat keys (`home.host`, `lobby.start`, `cat.<categoryKey>`, `diff.<difficultyKey>`, …) with `{name}`-style placeholders.
  - `t(lang, key, vars = {}) -> string`: when `vars.count` is a number it uses `key_one` (en: count === 1; fr: count < 2) or `key_other` if those exist, else `key`. Missing keys return the key itself.
  - `pickLang(tag?: string) -> 'en' | 'fr'`
  - `ordinal(lang, n) -> string`
  - `fmt(lang, n) -> string`

- [ ] **Step 1: Write the failing tests** in `tests/i18n.test.js`:

```js
test('every string exists in both languages, non-empty', () => {
  assert.deepEqual(Object.keys(STRINGS.fr).sort(), Object.keys(STRINGS.en).sort());
  for (const l of LANGS) for (const [k, v] of Object.entries(STRINGS[l])) assert.ok(v.trim(), `${l}.${k}`);
});
test('placeholders match between languages', () => { /* for each key: set of {x} names in en === in fr */ });
test('every category and difficulty has a label', () => {
  for (const c of CATEGORIES) for (const l of LANGS) assert.ok(STRINGS[l]['cat.' + c.key]);
  for (const d of Object.keys(DIFFICULTY)) for (const l of LANGS) assert.ok(STRINGS[l]['diff.' + d]);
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
test('pickLang', () => {
  assert.equal(pickLang('fr-CA'), 'fr'); assert.equal(pickLang('fr'), 'fr');
  assert.equal(pickLang('en-GB'), 'en'); assert.equal(pickLang('de-DE'), 'en'); assert.equal(pickLang(undefined), 'en');
});
test('ordinal', () => {
  assert.deepEqual([1, 2, 3, 11, 23].map(n => ordinal('en', n)), ['1st', '2nd', '3rd', '11th', '23rd']);
  assert.deepEqual([1, 2, 11].map(n => ordinal('fr', n)), ['1er', '2e', '11e']);
});
test('fmt', () => {
  assert.equal(fmt('en', 1234), '1,234');
  assert.equal(fmt('fr', 1234), '1\u202f234');
});
```

- [ ] **Step 2: Run** `node --test tests/i18n.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `js/i18n.js`.** Move every English string out of `index.html` and `app.js` into `STRINGS.en` with today's wording unchanged (read both files; about 60 HTML texts, 8 attributes and 55 strings in `app.js`), and write `STRINGS.fr` beside it. `wait.title` and `reveal.gotIt_one/_other` as pinned above.
- [ ] **Step 4: Run** `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** `js/i18n.js tests/i18n.test.js` — "i18n: English and French strings".

### Task 2: French questions and the room's question language

**Files:**
- Create: `js/bank-fr.js`, `tests/fixtures/quizz-facile.json` (60 real items from `?limit=1000&difficulty=facile`, every category present, saved as `{count, quizzes}`)
- Modify: `js/questions.js`, `js/game.js`
- Test: `tests/questions.test.js`, `tests/game.test.js`

**Interfaces:**
- Consumes: `BANK` shape `{ id, difficulty, cat, text, correct, wrong[3], fact }`.
- Produces:
  - `BANK_FR` (same shape, ids `bwfr-1…`, same order, difficulty and category as `BANK`).
  - `QUIZZ_BASE = 'https://quizzapi.jomoreschi.fr/api/v2/quiz'`
  - `QUIZZ_DIFFICULTY = { easy: 'facile', medium: 'normal', hard: 'difficile' }`
  - `QUIZZ_CATS`: our key → QuizzAPI categories, exactly as the spec lists (`sport_and_leisure → ['sport', 'jeux_videos']`, `society_and_culture → ['actu_politique']`, …).
  - `quizzUrl(difficulty) -> string`
  - `normalizeQuizz(item) -> raw | null`: id `'qz-' + item.id`, our category key, trimmed text and answers, `fact: ''`.
  - `getQuestions({ …existing, lang = 'en' })`: same return `{ questions, source }`.
  - `Game` takes and `configure`s `lang` (`'en' | 'fr'`, default `'en'`, anything else throws `Unknown language`); `snapshotFor` includes `lang`.

- [ ] **Step 1: Write the failing tests.**

```js
test('quizzUrl asks for the whole list at one difficulty', () => {
  assert.equal(quizzUrl('easy'), 'https://quizzapi.jomoreschi.fr/api/v2/quiz?limit=1000&difficulty=facile');
  assert.equal(quizzUrl('hard'), 'https://quizzapi.jomoreschi.fr/api/v2/quiz?limit=1000&difficulty=difficile');
});
test('normalizeQuizz maps a French item', () => { /* fixture item 0: id 'qz-'+id, cat in CATEGORIES keys, 3 wrong, fact '' */ });
test('normalizeQuizz rejects malformed items', () => {
  // missing answer; 2 badAnswers; answer repeated among badAnswers (case-insensitive); unknown category → null
});
test('French game uses QuizzAPI and the chosen categories', async () => {
  // fetchImpl records urls and serves the fixture; categories ['history','geography'], count 3
  // → one call to quizzUrl('easy'); every id starts 'qz-'; every cat in the chosen two; source 'api'
});
test('French game skips seen questions', async () => { /* seen holds all qz ids but 2 → those 2 + 'bwfr-' top-ups */ });
test('French game falls back to French built-ins, never English', async () => {
  // fetchImpl rejects → source 'bank', count 10, every id starts 'bwfr-'
});
test('French game treats a non-JSON answer as down', async () => {
  // fetchImpl → { ok: true, json: async () => { throw new SyntaxError('html') } } → source 'bank'
  // fetchImpl → { ok: true, json: async () => ({ quizzes: 'nope' }) } → source 'bank'
});
test('French built-ins mirror the English ones', () => {
  assert.equal(BANK_FR.length, BANK.length);
  BANK_FR.forEach((q, i) => {
    assert.equal(q.difficulty, BANK[i].difficulty); assert.equal(q.cat, BANK[i].cat);
    assert.notEqual(q.text, BANK[i].text); assert.ok(q.text.endsWith('\u00a0?'), q.text);
    assert.equal(new Set([q.correct, ...q.wrong].map(a => a.toLowerCase())).size, 4, q.text);
  });
  assert.equal(new Set(BANK_FR.map(q => q.id)).size, BANK_FR.length);
});
// game.test.js
test('a room remembers its question language', () => {
  // default snapshot lang 'en'; configure({...lang:'fr'}) → snapshot lang 'fr'; configure lang 'de' throws /Unknown language/
});
```

- [ ] **Step 2: Run** `npm test`. Expected: the new tests FAIL (missing exports), the old ones pass.
- [ ] **Step 3: Implement.** `fetchBatch` returns the parsed JSON and each caller checks its own shape (array for The Trivia API, `data.quizzes` array for QuizzAPI). The French branch makes one call, normalizes, keeps chosen categories, drops seen ids and repeated texts, shuffles, takes `count`, then tops up with `fromBank(BANK_FR, …)` (give `fromBank` the bank as its first parameter). Write `bank-fr.js` by translating every row of `bank.js`: keep proper nouns, use French names for places and works ("La Joconde", "Les Misérables"), French dates and units, translate the fact too.
- [ ] **Step 4: Run** `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** — "French questions: QuizzAPI with a translated built-in backup".

### Task 3: Interface in two languages

**Files:**
- Modify: `index.html`, `js/app.js`, `css/style.css`, `tests/harness.mjs`
- Create: `tests/e2e-french.mjs`; add it to the `e2e` script in `package.json`

**Interfaces:**
- Consumes: Task 1 `t`, `pickLang`, `ordinal`, `fmt`, `LANGS`; Task 2 `getQuestions({ lang })`, `Game#lang`, `snapshot.lang`.
- Produces (element ids the tests use): `#btn-lang` (top bar; shows the other language, "FR" or "EN"; `aria-label` "Français" / "English"), `#seg-qlang` (lobby radiogroup, buttons `data-v="en"` "English" and `data-v="fr"` "Français"), `#wait-qlang` (waiting screen line). Harness `newPage` gains `locale` (default `'en-US'`, passed to `newContext`) and `quizz: 'fixture' | 'down' | 'real'` (default `'fixture'`, routes `https://quizzapi.jomoreschi.fr/**`).

- [ ] **Step 1: Write the failing end-to-end tests** in `tests/e2e-french.mjs` (ports 8989/9999, scenario runner as in `e2e-guards.mjs`):
  1. `a French phone opens in French` — locale `fr-FR`: `#btn-host` reads "Organiser une partie", `<html lang="fr">`, `document.title` starts "Brainwave".
  2. `the EN/FR switch changes the screen and is remembered` — locale `en-US`: click `#btn-lang`, `#btn-host` reads "Organiser une partie"; reload, still French.
  3. `French room, each phone in its own language` — host `fr-FR`, `#seg-qlang [data-v="fr"]` is checked by default; phone A `fr-FR` and phone B `en-US` join; `#wait-qlang` reads "Questions en français" on A and "Questions in French" on B; start; `#q-text` on both equals one of the fixture's questions; A's `#play-status` is French, B's English; after reveal A's `#res-title` is French and `#fact` is not visible (QuizzAPI questions have no fact).
  4. `waiting screens follow the host's question language` — host `en-US` with a joined phone: click `#seg-qlang [data-v="fr"]` → phone's `#wait-qlang` reads "Questions in French"; reload host, `#seg-qlang [data-v="fr"]` still checked.
  5. `language switch mid-question keeps the pick` — phone picks tile 2, clicks `#btn-lang`: tile 2 still `.picked`, `#play-status` changed language, `#ring-num` still counting down.
  6. `French room with QuizzAPI down uses French built-ins` — `quizz: 'down'`, solo French host starts: `#q-text` is a `BANK_FR` text.
  7. `no English on French screens` — `fr-FR` host and phone through lobby, countdown, question, reveal, leaderboard and final: the visible text, `title`, `aria-label` and `placeholder` values, and every element's `::before`/`::after` `content`, contain none of `/\b(the|and|you|your|game|start|join|players|waiting|leaderboard|correct|ready|next|host|again|settings|answered)\b/i`.
  8. `no French screen overflows a 360px phone` — `fr-FR` phone at 360×740 on join, waiting, question, reveal and leaderboard: `document.documentElement.scrollWidth <= 360`.
- [ ] **Step 2: Run** `node tests/e2e-french.mjs`. Expected: every scenario FAILs (no `#btn-lang`, English only).
- [ ] **Step 3: Implement.** Mark HTML text with `data-i18n="key"` and attributes with `data-i18n-attr="aria-label:key;placeholder:key"`. In `app.js` hold `lang` (stored `bw-lang`, else `pickLang(navigator.language)`), `applyLang()` sets `<html lang>`, the title, every marked node and attribute, then re-renders the current screen from `lastState` (or the local host state). Every string in `app.js` goes through `t(lang, …)`; `ordinal` and `fmt` come from i18n. Lobby gains the question-language control (saved as `qlang`), passed to `Game` and to `getQuestions`. The waiting screen shows `#wait-qlang`. The footer credits both sources in the screen language: "Questions from The Trivia API and QuizzAPI (French) · built-in questions if they're offline" / "Questions : The Trivia API et QuizzAPI (en français) · questions intégrées en secours". The host's default name is `t(lang, 'host.defaultName')` ("Host" / "Hôte"). The "Did you know?" heading moves out of the stylesheet: `.fact::before { content: attr(data-label) }` with `data-label` set from `t(lang, 'reveal.fact')`.
- [ ] **Step 4: Run** `node tests/e2e-french.mjs` then `npm test && npm run e2e`. Expected: all PASS (existing English suites unchanged).
- [ ] **Step 5: Screenshot review.** Run `node tests/shots.mjs <dir>` in English and with `BW_SHOTS_LANG=fr` (add that switch: sets the pages' locale), read every French screenshot for clipped or wrapped text, and fix any.
- [ ] **Step 6: Commit** — "Interface in English and French".

### Task 4: Ship

**Files:**
- Modify: `README.md` (a "En français" line in how to play; both question sources under "Where the questions come from"), `tests/smoke.mjs` (`SMOKE_LANG=fr` plays a French room against the real QuizzAPI)

- [ ] **Step 1:** Run `npm test`, `npm run e2e`, `node tests/smoke.mjs` and `SMOKE_LANG=fr node tests/smoke.mjs`. Expected: all PASS; the French smoke shows a French question "(from QuizzAPI)".
- [ ] **Step 2:** Merge to `main`, push to `origin`, wait until the live site serves the new `js/i18n.js`, then play one French round on https://zoxazixa-alt.github.io/brainwave/ with a `fr-FR` host and phone. Expected: French screens, a French question, no page errors.
