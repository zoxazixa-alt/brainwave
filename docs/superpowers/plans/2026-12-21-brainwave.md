# Brainwave Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static party-trivia website where one person hosts and friends join from their phones with a link and a 4-letter code. It has three difficulties, questions that don't repeat, and polished game visuals.

**Architecture:** No build step. ES modules served as static files. The host's browser runs the game: a pure state machine in `js/game.js`. Phones connect to the host over PeerJS data channels and get an absolute state snapshot after every change. Questions come from The Trivia API, with a built-in fallback bank, and the host remembers question ids it has seen in localStorage.

**Tech Stack:** HTML/CSS/vanilla JS (ES modules); PeerJS 1.5.4 (jsDelivr UMD); qrcode-generator 1.4.4 (cdnjs); Google Fonts Unbounded + DM Sans; `node:test` for unit tests; Playwright (preinstalled) + npm `peer` server for end-to-end tests.

**Spec:** `docs/2026-12-21-brainwave-design.md`

## Global Constraints
- Must work from a plain static host (GitHub Pages), with no backend and no login
- PeerJS id is `brainwave-v1-<code lowercased>`. The code is 4 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ`.
- API: `https://the-trivia-api.com/v2/questions?limit=50&difficulties=<d>&categories=<csv>&types=text_choice`
- Categories (API key → label): music Music, sport_and_leisure Sport & Leisure, film_and_tv Film & TV, arts_and_literature Arts & Literature, history History, society_and_culture Society & Culture, science Science, geography Geography, food_and_drink Food & Drink, general_knowledge General Knowledge
- Time limits: easy 20000 ms, medium 15000 ms, hard 12000 ms. Multipliers: easy 1, medium 1.5, hard 2.
- Points for a correct answer: `round((500 + 500*max(0,1-elapsed/duration)) * mult) + min(300, 100*(streak-1))`, where streak counts the current answer. Wrong answer or no answer: 0 points and the streak resets.
- Lengths: 10, 15 or 20 questions
- Text that comes from the API or from other players is set with `textContent`, never `innerHTML`
- Answer colors: coral `#ff6b5b`, teal `#18c5b5`, sunflower `#ffc93c`, violet `#8b6cff`, each with a shape (▲ ◆ ● ■)
- Honor `prefers-reduced-motion`. Tap targets are at least 44px. Inputs use at least 16px text.
- Footer credit: "Questions from The Trivia API"

## Review Focus
1. A player reloads mid-game: they should come back under the same name with their score kept (e2e, Task 5)
2. The Trivia API is down or returns 429: the game should still start, using built-in questions (unit, Task 2)
3. Two players pick the same name: the second shows as "Sam 2" (unit, Task 1)
4. An answer arrives twice, or after time runs out: only the first answer that arrives in time counts (unit, Task 1)
5. A phone joins a code with no host: "No game found with that code" within about 8 s, not an endless spinner (e2e, Task 5)

---

### Task 1: Game engine

**Files:**
- Create: `package.json` (`"type":"module"`, script `"test": "node --test tests/"`), `js/game.js`
- Test: `tests/game.test.js`

**Interfaces:**
- Produces:
  - `DIFFICULTY: {easy:{ms:20000,mult:1,label:'Easy'}, medium:{ms:15000,mult:1.5,label:'Medium'}, hard:{ms:12000,mult:2,label:'Hard'}}`
  - `CATEGORIES: Array<{key:string,label:string}>` (the 10 listed above)
  - `makeCode(rng=Math.random): string`
  - `scoreAnswer({correct:boolean, elapsedMs:number, durationMs:number, difficulty:string, streak:number}): number`
  - `class Game`, constructed with `new Game({difficulty, length, categories, now=()=>Date.now()})`:
    - `addPlayer(key, name): {key,name,color,score,streak,connected}`. If the key exists, reconnect it and keep its score. Duplicate names get `" 2"`, `" 3"`, …. The color cycles a 10-color palette.
    - `removePlayer(key)`, `setConnected(key, bool)`
    - `phase: 'lobby'|'question'|'reveal'|'leaderboard'|'final'`
    - `startQuestion(q)`, where `q = {id, cat, text, choices:string[4], answer:number, fact?}`. Sets `phase='question'`, `index++`, and records `startedAt`.
    - `submitAnswer(key, choice): boolean`. False if not in the question phase, if the player already answered, or if `elapsed > durationMs + 500`.
    - `allAnswered(): boolean` (connected players only)
    - `reveal(): {answer, counts:number[4], fact, results:{[key]:{choice,correct,points,streak}}}`. Applies the scores and sets `phase='reveal'`.
    - `showLeaderboard()`, `finish()`, `isLastQuestion(): boolean`
    - `standings(): Array<{key,name,color,score,rank,connected}>`. Sorted by score descending. Tied scores share a rank.
    - `snapshotFor(key): object`, the absolute state for one phone: `{phase, index, total, difficulty, players: standings(), q: {cat,text,choices,durationMs,remainingMs}|null, reveal|null, you: {answered, choice, lastResult}}`. During the question phase the answer index is never included.
    - `resetForReplay()`: scores and streaks go to 0, `index=0`, `phase='lobby'`, players kept

- [ ] **Step 1: Write failing tests** in `tests/game.test.js` using `node:test` and `assert`:
  - `scoreAnswer` gives `1000` for an instant correct answer on easy (streak 1). It gives `1500` for correct on hard at elapsed 6000/12000 (streak 1). It gives `round(1000*1.5)+200=1700` for medium, instant, streak 3. It gives `0` for a wrong answer. The streak bonus is capped: streak 10 → `+300`.
  - `makeCode` returns 4 characters matching `/^[A-HJ-NP-Z]{4}$/`
  - Duplicate name: `addPlayer('a','Sam'); addPlayer('b','Sam')` → the second name is `'Sam 2'`
  - Reconnect: same key, new name → same score, `connected` true
  - `submitAnswer` twice → second returns false. After `now` passes `durationMs+501` → false.
  - `reveal()` counts per choice, awards points, resets the streak on a wrong answer, and treats no answer as wrong
  - `snapshotFor` during the question phase has no `answer` anywhere in `q`
  - `standings` ties: two players at 1000 both get rank 1, the next player gets rank 3
- [ ] **Step 2:** Run `npm test` → FAIL (module missing)
- [ ] **Step 3:** Implement `js/game.js` with the interfaces above. Inject `now` for every time read.
- [ ] **Step 4:** Run `npm test` → all pass
- [ ] **Step 5:** Commit `feat: game engine`

### Task 2: Question supply

**Files:**
- Create: `js/questions.js`, `js/bank.js`
- Test: `tests/questions.test.js`

**Interfaces:**
- Consumes: `CATEGORIES` from Task 1
- Produces:
  - `BANK: Array<{id:'bw-<n>', cat:string(category key), difficulty, text, correct, wrong:[3 strings], fact?}>`, about 150 entries, roughly 50 per difficulty. The facts must be timeless and unambiguous.
  - `normalizeApi(item): {id:'tta-'+item.id, cat:item.category, difficulty, text:item.question.text, correct:item.correctAnswer, wrong:item.incorrectAnswers.slice(0,3), fact:item.explanation||''}`
  - `toRound(raw, rng=Math.random): {id, cat, text, choices:string[4], answer:number, fact}` (shuffled)
  - `class SeenStore`, constructed with `new SeenStore(storage=globalThis.localStorage, key='bw-seen-v1', cap=20000)`: `has(id)`, `add(id)`, `size`. Tolerates storage that is missing or throws. Drops the oldest entries past the cap.
  - `async getQuestions({difficulty, categories, count, seen, fetchImpl=fetch, rng}): Promise<{questions: Round[], source:'api'|'mixed'|'bank'}>`. Up to 3 API requests, filtering out seen ids and duplicates. Any shortfall (network error, non-OK status, 429) is topped up from `BANK`, matching difficulty and category first and unseen first. If the result is still short, it relaxes to any category, then allows seen questions. It never returns fewer than `count` as long as the bank has that many for the difficulty.

- [ ] **Step 1: Write failing tests:**
  - `normalizeApi` maps the sample item shape (copy one real item from the spec's API into the test)
  - `toRound` contains the correct answer at `answer`, and has 4 unique choices
  - `SeenStore` with a fake storage persists across instances. With storage that throws, it doesn't throw.
  - `getQuestions` with `fetchImpl` returning 50 items, of which 10 are already seen → 10 questions, none seen
  - `getQuestions` with `fetchImpl` rejecting → `source:'bank'`, `count` questions, all of the requested difficulty
  - `getQuestions` with `fetchImpl` returning `{ok:false,status:429}` → falls back to the bank
  - Bank integrity: each entry has 3 wrong answers, none equal to `correct` (case-insensitive), a valid category key, ids are unique, and there are at least 45 per difficulty
- [ ] **Step 2:** `npm test` → FAIL
- [ ] **Step 3:** Implement both files. The URL is built exactly as in Global Constraints, with `categories` omitted when all 10 are selected.
- [ ] **Step 4:** `npm test` → pass
- [ ] **Step 5:** Commit `feat: question supply with fallback bank`

### Task 3: Networking layer

**Files:**
- Create: `js/net.js`

**Interfaces:**
- Consumes: global `Peer` (PeerJS UMD), and `window.BW_CONFIG?.peer` (an optional PeerJS options override used by tests)
- Produces:
  - `peerId(code): string` → `'brainwave-v1-'+code.toLowerCase()`
  - `async hostRoom({makeCode, onHello, onAnswer, onLeave}): {code, send(key,msg), broadcast(fnKeyToMsg), close()}`. Retries with a new code on PeerJS error `unavailable-id`, up to 5 times. `onHello(conn, {key,name})` must return a welcome or reject message, which is sent back.
  - `async joinRoom({code, key, name, onState, onClosed}): {answer(choice), leave()}`. Rejects with `Error('not-found')` if no open connection within 8000 ms or on PeerJS `peer-unavailable`. Auto-reconnects once on an unexpected close before calling `onClosed`.
  - Messages (JSON). Phone → host: `{t:'hello',key,name}`, `{t:'answer',choice}`. Host → phone: `{t:'welcome',key,name,color}`, `{t:'reject',reason}`, `{t:'state',s:<snapshotFor(key)>}`, `{t:'kicked'}`.
  - The answer time is measured on the host when the message arrives. Phones never send timestamps.
- [ ] **Step 1:** Implement `js/net.js`. Its behavior is verified by the end-to-end tests in Task 5. A unit test for `peerId` goes in `tests/game.test.js`.
- [ ] **Step 2:** `npm test` → pass. Commit `feat: peer networking`.

### Task 4: Interface, look and sound

**Files:**
- Create: `index.html`, `css/style.css`, `js/app.js`, `js/sound.js`

**Interfaces:**
- Consumes: everything above
- Produces: screens with stable ids for tests: `#home`, `#host-setup` (lobby), `#join`, `#wait`, `#play`, `#reveal`, `#board`, `#final`. Buttons: `#btn-host`, `#btn-join`, `#join-code`, `#join-name`, `#btn-join-go`, `#host-name`, `#btn-start`, `.tile[data-i]`, `#btn-next`, `#btn-again`. Room code text is in `#room-code`. Player list items are `.player`. The error line is `#join-error`. The score is in `#my-score`.
- Look and behavior come from the spec's "How it plays" and "Look" sections. Players' phones show the question, the 4 tiles, the timer ring and their status. The host screen shows the same plus the answered count and the Next button. When the host is playing, the host's tiles are tappable.
- The host auto-advances: reveal 5 s, then the leaderboard for 4 s, then the next question. Tapping `#btn-next` skips the wait.
- Questions are prefetched when the host taps Start. A 3-2-1 countdown plays while they load.
- `#K7QP`-style hashes prefill the join code.
- Lobby: QR code and Copy link for `location.origin+location.pathname+'#'+code`; a ✕ on each `.player` chip removes that player (sends `{t:'kicked'}`); settings controls are difficulty, length, the 10 category toggles (at least one stays on) and "I'm playing too".
- Final: `#btn-again` (same settings, new questions) and "New settings" (back to the lobby). Phones show "Host disconnected" with a Home button when `onClosed` fires.
- `sound.js`: `play(name)` for tick/correct/wrong/start/win, made with WebAudio oscillators. Muted state is stored in localStorage. `unlock()` is called on the first tap.
- [ ] **Step 1:** Build the screens and serve them locally: `npx http-server -p 8080 -c-1 .`
- [ ] **Step 2:** Use Playwright to take screenshots of home, lobby, question, reveal and final at 390×844 and 1280×800 (`deviceScaleFactor` 1). Look at them and fix layout problems.
- [ ] **Step 3:** Commit `feat: game interface`

### Task 5: Multiplayer end-to-end test

**Files:**
- Create: `tests/e2e.mjs` (plain Node script using `require('playwright')`), with devDependency `peer@1.0.2`
- [ ] **Step 1: Write the test script**. It starts `PeerServer({port:9000,path:'/'})` and a static server, then opens 3 pages: host plus phones "Ada" and "Ben". Each page gets `addInitScript` setting `BW_CONFIG={peer:{host:'localhost',port:9000,path:'/',secure:false}}`, and a `page.route` for `the-trivia-api.com` returns 50 fixture questions. Assertions:
  - Both names appear in the host's `.player` list
  - The host starts a 10-question Easy game, and both phones show `#play` with the same question text
  - Ada taps the correct tile and Ben taps a wrong one: Ada's `#my-score` > 0 and Ben's = 0
  - Ada reloads during the leaderboard, rejoins, and her score is unchanged (Review Focus 1)
  - Joining code `ZZZZ` with no host shows `#join-error` containing "No game found" within 10 s (Review Focus 5)
  - The game reaches `#final` after 10 questions, using `#btn-next` to skip the waits
- [ ] **Step 2:** `node tests/e2e.mjs` → all pass
- [ ] **Step 3:** Smoke-test against the real PeerJS cloud and the real API: one host and one phone, no overrides. Report the result whether it passes or fails.
- [ ] **Step 4:** Commit `test: multiplayer e2e`

### Task 6: Ship

**Files:**
- Create: `README.md` (how to play and how to host your own copy), `.nojekyll`, `.gitignore` (`node_modules`)
- [ ] **Step 1:** Offer the user a new repository named `brainwave-trivia` (it must be public for free GitHub Pages)
- [ ] **Step 2:** Push `main` and enable Pages: `gh api -X POST repos/<owner>/brainwave-trivia/pages -f 'source[branch]=main' -f 'source[path]=/'`
- [ ] **Step 3:** Poll `gh api repos/<owner>/brainwave-trivia/pages/builds/latest` until `status: built`, then load the live URL with Playwright and confirm the home screen renders
