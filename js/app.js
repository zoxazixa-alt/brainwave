// Brainwave app: screens, host flow and phone flow.
import { Game, CATEGORIES, DIFFICULTY, makeCode, cleanName } from './game.js';
import { getQuestions, SeenStore } from './questions.js';
import { hostRoom, joinRoom } from './net.js';
import * as sound from './sound.js';

{
  const $ = id => document.getElementById(id);
  const SCREENS = ['home', 'join', 'host-setup', 'wait', 'starting', 'play', 'board', 'final', 'closed'];
  // The host's own seat. Random per page so no phone can claim it with a hello.
  const HOST_KEY = 'host-' + randomKey();
  const MAX_PLAYERS = 40;
  const TIMING = { countdown: 3000, reveal: 5500, board: 4500, ...(globalThis.BW_CONFIG?.timing || {}) };
  const ROW_H = 68;
  const ARC = 119.38;
  const CAT_LABEL = Object.fromEntries(CATEGORIES.map(c => [c.key, c.label]));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };

  let role = null;      // 'host' | 'player' | null
  let host = null;      // { game, net, settings, seen, questions, timer, token }
  let player = null;    // { code, key, name, net }
  let lastState = null; // last snapshot rendered
  let current = 'home';
  const view = { rows: new Set(), coolTimer: 0, key: '', deadline: 0, duration: 1, picked: null, raf: 0, lastSecond: -1, countdown: 0, boardTimer: 0 };

  // ---------- helpers ----------
  function show(id) {
    if (current === id) return;
    current = id;
    for (const s of SCREENS) $(s).hidden = s !== id;
    window.scrollTo({ top: 0 });
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function avatar(p, cls = '') {
    const a = el('span', 'avatar ' + cls, (Array.from(p.name || '?')[0] || '?').toUpperCase());
    a.style.background = p.color || 'var(--glass2)';
    return a;
  }
  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  const fmt = n => Number(n || 0).toLocaleString('en-US');
  let toastTimer = 0;
  function toast(msg, { sticky = false } = {}) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    if (!sticky) toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }
  function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; }
  function announce(msg) { $('announce').textContent = msg; }
  // Keep the screen on during a game. The browser drops the lock whenever the page is
  // hidden, so take it again each time the page comes back.
  let wakeLock = null;
  let wantAwake = false;
  async function keepAwake(on) {
    wantAwake = on;
    try {
      if (on && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') {
        const lock = await navigator.wakeLock.request('screen');
        wakeLock = lock;
        lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
      }
      if (!on && wakeLock) { const lock = wakeLock; wakeLock = null; await lock.release(); }
    } catch { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wantAwake) keepAwake(true);
  });
  function randomKey() {
    const a = new Uint8Array(12);
    crypto.getRandomValues(a);
    return Array.from(a, b => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
  }

  // ---------- one seat per tab ----------
  // A player's key is their seat in a game. Each tab keeps its own in sessionStorage, so a
  // reload gets the same seat back. A new tab reuses the browser's saved key (to get back in
  // after the browser dropped the tab) only if no other open tab is using it right now.
  const tabStore = {
    get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch { /* ignore */ } },
  };
  function timeoutSignal(ms) {
    if (AbortSignal.timeout) return AbortSignal.timeout(ms);
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
  }
  // Hold a lock named after the key for as long as this page lives; resolves true once held.
  function holdSeat(key, waitMs = 0) {
    const locks = navigator.locks;
    if (!locks) return Promise.resolve(true); // no way to tell tabs apart: share, as before
    return new Promise(resolve => {
      const opts = waitMs ? { signal: timeoutSignal(waitMs) } : { ifAvailable: true };
      locks.request('bw-seat-' + key, opts, lock => {
        resolve(!!lock);
        return lock ? new Promise(() => {}) : undefined;
      }).catch(() => resolve(false));
    });
  }
  async function pickSeatKey() {
    const mine = tabStore.get('bw-key');
    // After a reload the old page may still be letting go of its lock, so wait a moment.
    // A duplicated tab copies sessionStorage too; its original keeps the lock, so this fails.
    if (mine && await holdSeat(mine, 1500)) return mine;
    const saved = store.get('bw-key');
    if (saved && saved !== mine && await holdSeat(saved)) { tabStore.set('bw-key', saved); return saved; }
    const fresh = randomKey();
    await holdSeat(fresh);
    tabStore.set('bw-key', fresh);
    if (!saved) store.set('bw-key', fresh);
    return fresh;
  }
  let seat = null;
  const seatKey = () => (seat ||= pickSeatKey());

  // ---------- home & join ----------
  function goHome(notice = '') {
    role = null; host = null; player = null; lastState = null;
    stopRing(); clearInterval(view.countdown); clearInterval(view.boardTimer);
    keepAwake(false);
    window.onbeforeunload = null;
    $('room-pill').hidden = true;
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    $('home-notice').textContent = notice;
    $('home-notice').hidden = !notice;
    view.key = '';
    view.rows.clear();
    current = '';
    show('home');
  }

  function leaveCurrent() {
    if (role === 'host') { clearTimeout(host.timer); host.token++; host.net?.close(); }
    if (role === 'player') { player.net?.leave(); tabStore.del('bw-session'); }
  }

  function showJoin(code = '') {
    $('join-code').value = code.toUpperCase();
    $('join-name').value = $('join-name').value || store.get('bw-name') || '';
    $('join-error').textContent = '';
    current = '';
    show('join');
    (code ? $('join-name') : $('join-code')).focus({ preventScroll: true });
  }

  async function join(code, name) {
    const btn = $('btn-join-go');
    btn.disabled = true;
    btn.textContent = 'Joining…';
    $('join-error').textContent = '';
    const key = await seatKey();
    store.set('bw-name', name);
    try {
      const net = await joinRoom({
        code, key, name,
        onState: s => { lastState = s; render(s, false); },
        onClosed: reason => {
          const lost = reason === 'lost';
          if (!lost) tabStore.del('bw-session');
          role = null;
          player = null;
          lastState = null;
          view.key = '';
          keepAwake(false);
          hideToast();
          $('room-pill').hidden = true;
          $('closed-title').textContent = lost ? 'Lost connection to the game' : 'The host ended the game';
          $('closed-text').textContent = lost ? 'Check your connection, then try rejoining. Your score is kept while the game is running.' : 'Thanks for playing!';
          $('btn-rejoin').hidden = !lost;
          $('btn-rejoin').dataset.code = code;
          $('btn-rejoin').dataset.name = name;
          current = '';
          show('closed');
        },
        onKicked: () => { tabStore.del('bw-session'); goHome('The host removed you from that game.'); },
        onReconnecting: () => toast('Connection dropped. Reconnecting…', { sticky: true }),
        onReconnected: () => toast('Back in the game'),
      });
      role = 'player';
      player = { code, key, name: net.name, net };
      tabStore.set('bw-session', JSON.stringify({ code, name, key, at: Date.now() }));
      if (location.hash !== '#' + code) history.replaceState(null, '', '#' + code);
      $('room-pill').textContent = code;
      $('room-pill').hidden = false;
      keepAwake(true);
      if (!lastState) { current = ''; show('wait'); }
    } catch (err) {
      const m = String(err?.message || err);
      $('join-error').textContent =
        m === 'not-found' ? 'No game found with that code. Check the code and that the host\'s screen is still open.'
          : m === 'full' ? 'That game is full.'
              : m === 'removed' ? 'The host removed you from this game.'
                : 'Couldn\'t reach the game. Check your connection and try again.';
      if (current !== 'join') showJoin(code);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Join';
    }
  }

  // ---------- hosting ----------
  function defaultSettings() {
    let saved = {};
    try { saved = JSON.parse(store.get('bw-settings') || '{}'); } catch { /* ignore */ }
    const cats = Array.isArray(saved.categories) ? saved.categories.filter(c => CAT_LABEL[c]) : [];
    return {
      difficulty: DIFFICULTY[saved.difficulty] ? saved.difficulty : 'medium',
      length: [10, 15, 20].includes(saved.length) ? saved.length : 10,
      categories: cats.length ? cats : CATEGORIES.map(c => c.key),
      plays: saved.plays !== false,
    };
  }

  async function startHosting() {
    role = 'host';
    const settings = defaultSettings();
    host = { settings, game: new Game(settings), net: null, seen: new SeenStore(), questions: null, timer: 0, token: 0, removed: new Set() };
    $('host-name').value = store.get('bw-name') || '';
    if (settings.plays) host.game.addPlayer(HOST_KEY, hostName());
    $('room-code').textContent = '····';
    $('qr').replaceChildren();
    $('invite-url').textContent = '';
    $('host-status').textContent = 'Opening your room…';
    current = '';
    renderLocal();
    try {
      const mine = host;
      const net = await hostRoom({
        makeCode,
        onHello: ({ key, name }) => {
          const g = mine.game;
          if (key === HOST_KEY) return { t: 'reject', reason: 'closed' };
          if (mine.removed.has(key)) return { t: 'reject', reason: 'removed' };
          if (!g.hasPlayer(key) && g.players.size >= MAX_PLAYERS) return { t: 'reject', reason: 'full' };
          const isNew = !g.hasPlayer(key);
          const p = g.addPlayer(key, name);
          if (isNew) { sound.play('join'); announce(p.name + ' joined'); }
          return { t: 'welcome', key, name: p.name, color: p.color };
        },
        onJoined: () => broadcast(),
        onAnswer: (key, choice, qi) => handleAnswer(key, choice, qi),
        onSignal: ok => {
          if (ok) toast('Game server reconnected');
          else toast('Lost the game server. Players already in can keep playing; new players can join once it\'s back.', { sticky: true });
        },
        onLeave: key => {
          mine.game.setConnected(key, false);
          broadcast();
          if (mine.game.phase === 'question' && mine.game.allAnswered()) later(doReveal, 600);
        },
        onBack: key => { mine.game.setConnected(key, true); broadcast(); },
        onError: err => { if (err?.type !== 'peer-unavailable') toast('Connection hiccup. Players can keep playing.'); },
      });
      if (host !== mine) { net.close(); return; }
      host.net = net;
      showInvite(net.code);
      renderLocal();
      window.onbeforeunload = () => (host && host.game.players.size > (host.settings.plays ? 1 : 0) ? 'Leaving will end the game for everyone.' : undefined);
      keepAwake(true);
    } catch {
      $('host-status').replaceChildren(el('span', '', 'Couldn\'t open a room. Check your connection. '));
      const retry = el('button', 'btn ghost', 'Try again');
      retry.type = 'button';
      retry.style.marginTop = '10px';
      retry.addEventListener('click', startHosting);
      $('host-status').append(retry);
    }
  }

  function inviteUrl(code) { return location.origin + location.pathname + '#' + code; }

  function showInvite(code) {
    const url = inviteUrl(code);
    $('room-code').textContent = code;
    $('invite-url').textContent = url.replace(/^https?:\/\//, '');
    $('host-status').textContent = 'Friends open the link or scan the code to join.';
    $('room-pill').textContent = code;
    $('room-pill').hidden = false;
    if (globalThis.qrcode) {
      const qr = globalThis.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      $('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    }
  }

  function hostName() { return cleanName($('host-name').value || store.get('bw-name') || 'Host'); }

  function saveSettings() { store.set('bw-settings', JSON.stringify(host.settings)); }

  function applySettings() {
    const g = host.game;
    if (g.phase !== 'lobby' && g.phase !== 'final') return;
    g.configure(host.settings);
    saveSettings();
    broadcast();
  }

  function later(fn, ms) {
    clearTimeout(host.timer);
    host.timer = setTimeout(fn, ms);
  }

  function broadcast() {
    if (!host) return;
    host.net?.broadcast(k => ({ t: 'state', s: host.game.snapshotFor(k) }));
    renderLocal();
  }
  function renderLocal() {
    if (!host) return;
    const s = host.game.snapshotFor(HOST_KEY);
    lastState = s;
    render(s, true);
  }

  function handleAnswer(key, choice, qi) {
    const g = host.game;
    if (qi != null && qi !== g.index) return; // an answer meant for an earlier question
    if (!g.submitAnswer(key, choice)) return;
    broadcast();
    if (g.allAnswered()) later(doReveal, 700);
  }

  async function startGame() {
    const g = host.game;
    if (g.phase === 'final') g.resetForReplay();
    g.configure(host.settings);
    const token = ++host.token;
    g.prepare();
    broadcast();
    const began = Date.now();
    const { questions, source } = await getQuestions({
      difficulty: g.difficulty, categories: g.categories, count: g.length, seen: host.seen,
    });
    if (!host || token !== host.token) return;
    const wait = Math.max(0, TIMING.countdown - (Date.now() - began));
    if (source === 'bank') toast('The question service is busy, so this round uses built-in questions.');
    host.questions = questions;
    later(nextQuestion, wait);
  }

  function nextQuestion() {
    const g = host.game;
    const q = host.questions?.[g.index];
    if (!q) { g.finish(); broadcast(); return; }
    host.seen.add(q.id);
    g.startQuestion(q);
    broadcast();
    later(doReveal, g.durationMs + 400);
  }

  function doReveal() {
    const g = host.game;
    if (g.phase !== 'question') return;
    g.reveal();
    broadcast();
    later(showBoard, TIMING.reveal);
  }

  function showBoard() {
    const g = host.game;
    if (g.isLastQuestion()) { g.finish(); broadcast(); return; }
    g.showLeaderboard();
    broadcast();
    later(nextQuestion, TIMING.board);
  }

  function hostNext() {
    const p = host?.game.phase;
    if (p === 'question') doReveal();
    else if (p === 'reveal') showBoard();
    else if (p === 'leaderboard') nextQuestion();
  }

  // The host's Next buttons sleep for a moment whenever the screen changes, so a double
  // tap, or a tap racing the automatic reveal, can't skip the phase everyone is about to see.
  function coolNextButtons() {
    const btns = [$('btn-next'), $('btn-board-next')];
    for (const b of btns) { b.disabled = true; b.classList.add('cooling'); }
    clearTimeout(view.coolTimer);
    view.coolTimer = setTimeout(() => {
      for (const b of btns) { b.disabled = false; b.classList.remove('cooling'); }
    }, 450);
  }

  // ---------- rendering ----------
  function render(s, isHost) {
    const key = s.phase + ':' + s.index;
    const entering = key !== view.key;
    view.key = key;
    if (entering && isHost) coolNextButtons();
    if (s.phase !== 'question') stopRing();
    if (s.phase !== 'starting') clearInterval(view.countdown);
    if (s.phase !== 'leaderboard') clearInterval(view.boardTimer);
    switch (s.phase) {
      case 'lobby':
        if (isHost) { show('host-setup'); renderLobby(s); } else { show('wait'); renderWait(s); }
        break;
      case 'starting': show('starting'); renderStarting(s, entering); break;
      case 'question':
      case 'reveal': show('play'); renderPlay(s, isHost, entering); break;
      case 'leaderboard': show('board'); renderBoard(s, isHost, entering); break;
      case 'final': show('final'); renderFinal(s, isHost, entering); break;
    }
  }

  function playerRow(p, s, { kick = false } = {}) {
    const li = el('li', 'player' + (p.connected ? '' : ' off') + (view.rows.has(p.id) ? '' : ' new'));
    view.rows.add(p.id);
    li.dataset.id = p.id;
    li.append(avatar(p), el('span', 'nm', p.name));
    if (p.id === s.you.id) li.append(el('span', 'you-tag', 'You'));
    if (!p.connected) li.append(el('span', 'hint', 'away'));
    const key = kick ? host.game.keyOf(p.id) : null;
    if (key && key !== HOST_KEY) {
      const x = el('button', 'x', '✕');
      x.type = 'button';
      x.setAttribute('aria-label', 'Remove ' + p.name);
      x.addEventListener('click', () => {
        host.removed.add(key); // they stay out for the rest of this room
        host.net?.kick(key);
        host.game.removePlayer(key);
        broadcast();
      });
      li.append(x);
    }
    return li;
  }

  function renderLobby(s) {
    const st = host.settings;
    for (const b of $('seg-difficulty').children) b.setAttribute('aria-checked', String(b.dataset.v === st.difficulty));
    for (const b of $('seg-length').children) b.setAttribute('aria-checked', String(Number(b.dataset.v) === st.length));
    for (const b of $('cat-chips').children) b.setAttribute('aria-pressed', String(st.categories.includes(b.dataset.v)));
    $('host-plays').checked = st.plays;
    $('host-name').hidden = !st.plays;
    $('lobby-players').replaceChildren(...s.players.map(p => playerRow(p, s, { kick: true })));
    const others = s.players.filter(p => host.game.keyOf(p.id) !== HOST_KEY);
    $('player-count').textContent = String(s.players.length);
    $('lobby-empty').hidden = others.length > 0;
    const ready = s.players.some(p => p.connected) && host.net;
    $('btn-start').disabled = !ready;
    $('btn-start').textContent = others.length ? 'Start game' : (st.plays ? 'Start solo' : 'Start game');
  }

  function renderWait(s) {
    const me = s.players.find(p => p.id === s.you.id) || { name: player?.name || '?', color: '' };
    $('wait-avatar').replaceWith(Object.assign(avatar(me, 'xl'), { id: 'wait-avatar' }));
    $('wait-title').textContent = `You're in, ${me.name}!`;
    $('wait-text').textContent = `Waiting for the host to start · ${DIFFICULTY[s.difficulty].label} · ${s.total} questions`;
    $('wait-players').replaceChildren(...s.players.map(p => playerRow(p, s)));
  }

  function renderStarting(s, entering) {
    $('start-meta').textContent = `${DIFFICULTY[s.difficulty].label} · ${s.total} questions`;
    if (!entering) return;
    let n = 3;
    $('start-label').textContent = 'Get ready';
    $('start-num').textContent = String(n);
    sound.play('count');
    clearInterval(view.countdown);
    view.countdown = setInterval(() => {
      n--;
      if (n > 0) { $('start-num').textContent = String(n); sound.play('count'); return; }
      clearInterval(view.countdown);
      $('start-num').textContent = '…';
      $('start-label').textContent = 'Loading questions';
    }, 1000);
  }

  function renderPlay(s, isHost, entering) {
    const q = s.q;
    const inQ = s.phase === 'question';
    const tiles = $('tiles');
    const playing = s.you.name != null;
    if (entering && inQ) {
      view.picked = null;
      view.duration = q.durationMs;
      view.deadline = performance.now() + q.remainingMs;
      view.lastSecond = -1;
      sound.play('go');
      announce(`Question ${s.index}: ${q.text}`);
      startRing();
    } else if (inQ) {
      const d = performance.now() + q.remainingMs;
      if (Math.abs(d - view.deadline) > 1000) view.deadline = d;
    }
    $('q-num').textContent = `${s.index} / ${s.total}`;
    $('q-cat').textContent = CAT_LABEL[q.cat] || String(q.cat || '').replace(/_/g, ' ');
    $('q-text').textContent = q.text;
    const picked = s.you.choice ?? view.picked;
    tiles.classList.toggle('locked', inQ && picked != null);
    tiles.classList.toggle('revealed', !inQ);
    const counts = !inQ && s.reveal ? s.reveal.counts : null;
    const given = counts ? counts.reduce((a, b) => a + b, 0) : 0;
    for (const t of tiles.children) {
      const i = Number(t.dataset.i);
      t.querySelector('span').textContent = q.choices[i];
      t.setAttribute('aria-label', `${'ABCD'[i]}: ${q.choices[i]}` + (counts ? `, picked by ${counts[i]}` : ''));
      t.querySelector('.share').style.width = (given ? (100 * counts[i] / given).toFixed(1) : '0') + '%';
      t.classList.toggle('picked', picked === i);
      t.classList.toggle('right', !inQ && s.reveal?.answer === i);
      t.querySelector('.cnt').textContent = counts ? String(counts[i]) : '';
      t.disabled = !(inQ && playing && picked == null);
    }
    $('host-ctl').hidden = !isHost;
    const live = s.players.filter(p => p.connected).length;
    $('answered').textContent = inQ ? `${s.answeredCount} of ${live} answered` : '';
    $('btn-next').textContent = inQ ? 'Reveal now' : 'Leaderboard';
    $('play-status').textContent = !inQ ? '' : !playing ? 'Waiting for answers…' : picked != null ? 'Locked in. Waiting for the others…' : 'Tap your answer';
    $('reveal').hidden = inQ;
    if (inQ) return;
    if (entering) { $('ring-num').textContent = '0'; $('ring-arc').style.strokeDashoffset = String(ARC); }
    const r = s.you.lastResult;
    const box = $('result');
    if (r) {
      box.className = 'result ' + (r.correct ? 'good' : 'bad');
      $('res-title').textContent = r.correct ? 'Correct!' : r.choice == null ? 'Time\'s up!' : 'Not quite';
      $('res-points').textContent = '+' + fmt(r.points);
      const parts = [];
      if (r.correct && r.streak >= 2) parts.push(`Streak ×${r.streak}`);
      if (s.you.rank) parts.push(`You're ${ordinal(s.you.rank)} of ${s.players.length}`);
      $('res-meta').textContent = parts.join(' · ');
      if (entering) { sound.play(r.correct ? 'correct' : 'wrong'); announce(r.correct ? 'Correct' : 'Wrong answer'); }
    } else {
      const got = s.reveal.counts[s.reveal.answer];
      box.className = 'result';
      $('res-title').textContent = 'The answer';
      $('res-points').textContent = q.choices[s.reveal.answer];
      $('res-meta').textContent = `${got} of ${s.players.length} got it right`;
      if (entering) sound.play('reveal');
    }
    $('fact').textContent = s.reveal.fact || '';
  }

  function startRing() {
    stopRing();
    const tick = () => {
      const left = Math.max(0, view.deadline - performance.now());
      const frac = Math.min(1, left / view.duration);
      $('ring-arc').style.strokeDashoffset = String(ARC * (1 - frac));
      const sec = Math.ceil(left / 1000);
      $('ring-num').textContent = String(sec);
      $('ring').classList.toggle('low', sec <= 5);
      if (sec !== view.lastSecond) {
        if (sec <= 5 && sec > 0 && view.lastSecond !== -1) sound.play('tick');
        view.lastSecond = sec;
      }
      if (left > 0) view.raf = requestAnimationFrame(tick);
    };
    view.raf = requestAnimationFrame(tick);
  }
  function stopRing() { cancelAnimationFrame(view.raf); $('ring').classList.remove('low'); }

  function rankRow(p, s, { delta = true } = {}) {
    const li = el('li', p.id === s.you.id ? 'me' : '');
    li.dataset.id = p.id;
    const sc = el('span', 'sc', fmt(p.score));
    li.append(el('span', 'rk', String(p.rank)), avatar(p), el('span', 'nm', p.name));
    if (delta) li.append(el('span', 'delta' + (p.last ? '' : ' zero'), p.last ? '+' + fmt(p.last) : '+0'));
    li.append(sc);
    return { li, sc };
  }

  function renderBoard(s, isHost, entering) {
    $('board-title').textContent = s.you.rank ? `You're ${ordinal(s.you.rank)}` : 'Leaderboard';
    $('board-sub').textContent = `After question ${s.index} of ${s.total}`;
    const list = $('ranks');
    const before = [...s.players].sort((a, b) => (b.score - b.last) - (a.score - a.last));
    const rows = s.players.map(p => ({ p, ...rankRow(p, s) }));
    list.style.height = (s.players.length * ROW_H - 8) + 'px';
    list.replaceChildren(...rows.map(r => r.li));
    rows.forEach((r, i) => {
      const from = before.indexOf(r.p);
      r.li.style.top = ((entering && !reduceMotion ? from : i) * ROW_H) + 'px';
    });
    if (entering && !reduceMotion) {
      rows.forEach(r => { r.sc.textContent = fmt(r.p.score - r.p.last); });
      requestAnimationFrame(() => requestAnimationFrame(() => {
        rows.forEach((r, i) => { r.li.style.top = (i * ROW_H) + 'px'; });
        countUp(rows);
      }));
    }
    $('btn-board-next').hidden = !isHost;
    if (entering) {
      let left = Math.round(TIMING.board / 1000);
      const say = () => { $('board-next').textContent = left > 0 ? `Next question in ${left}…` : 'Here it comes…'; };
      say();
      clearInterval(view.boardTimer);
      view.boardTimer = setInterval(() => { left--; say(); if (left <= 0) clearInterval(view.boardTimer); }, 1000);
    }
  }

  function countUp(rows) {
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / 900);
      const e = 1 - (1 - k) ** 3;
      for (const r of rows) r.sc.textContent = fmt(Math.round(r.p.score - r.p.last + r.p.last * e));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderFinal(s, isHost, entering) {
    const top = s.players.slice(0, 3);
    const order = [[top[1], 'p2', 2], [top[0], 'p1', 1], [top[2], 'p3', 3]];
    $('podium').replaceChildren(...order.map(([p, cls]) => {
      const d = el('div', 'pod ' + cls + (p ? '' : ' empty'));
      if (!p) return d;
      d.append(avatar(p), el('div', 'nm', p.name), el('div', 'sc', fmt(p.score) + ' pts'), el('div', 'block', String(p.rank)));
      return d;
    }));
    $('final-ranks').replaceChildren(...s.players.map(p => rankRow(p, s, { delta: false }).li));
    $('final-title').textContent = !s.you.rank ? 'Final scores'
      : s.you.rank === 1 ? 'You win!' : `You finished ${ordinal(s.you.rank)}`;
    $('final-host').hidden = !isHost;
    $('final-wait').hidden = isHost;
    if (entering) { sound.play('win'); confetti(); }
  }

  // ---------- confetti ----------
  function confetti() {
    if (reduceMotion) return;
    const c = $('confetti');
    const ctx = c.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    const colors = ['#ff6b5b', '#18c5b5', '#ffc93c', '#8b6cff', '#ffffff'];
    const bits = Array.from({ length: 170 }, () => ({
      x: Math.random() * c.width, y: -Math.random() * c.height * 0.6,
      vx: (Math.random() - 0.5) * 3 * dpr, vy: (2 + Math.random() * 4) * dpr,
      r: (4 + Math.random() * 6) * dpr, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3,
      color: colors[Math.floor(Math.random() * colors.length)], shape: Math.floor(Math.random() * 3),
    }));
    const t0 = performance.now();
    const frame = now => {
      ctx.clearRect(0, 0, c.width, c.height);
      for (const b of bits) {
        b.x += b.vx; b.y += b.vy; b.vy += 0.04 * dpr; b.a += b.va;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.fillStyle = b.color;
        if (b.shape === 0) ctx.fillRect(-b.r, -b.r / 2, b.r * 2, b.r);
        else if (b.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, b.r / 1.6, 0, 7); ctx.fill(); }
        else { ctx.beginPath(); ctx.moveTo(0, -b.r); ctx.lineTo(b.r, b.r); ctx.lineTo(-b.r, b.r); ctx.fill(); }
        ctx.restore();
      }
      if (now - t0 < 4200) requestAnimationFrame(frame); else ctx.clearRect(0, 0, c.width, c.height);
    };
    requestAnimationFrame(frame);
  }

  // ---------- events ----------
  function buildChips() {
    $('cat-chips').replaceChildren(...CATEGORIES.map(c => {
      const b = el('button', '', c.label);
      b.type = 'button';
      b.dataset.v = c.key;
      return b;
    }));
  }

  function bind() {
    document.addEventListener('pointerdown', () => sound.unlock(), { capture: true });
    document.addEventListener('keydown', () => sound.unlock(), { capture: true });

    $('btn-mute').setAttribute('aria-pressed', String(sound.isMuted()));
    $('btn-mute').addEventListener('click', () => {
      sound.setMuted(!sound.isMuted());
      $('btn-mute').setAttribute('aria-pressed', String(sound.isMuted()));
      $('btn-mute').setAttribute('aria-label', sound.isMuted() ? 'Unmute sounds' : 'Mute sounds');
    });

    $('btn-home').addEventListener('click', () => {
      if (role && !confirm(role === 'host' ? 'End this game for everyone?' : 'Leave this game?')) return;
      leaveCurrent();
      goHome();
    });
    $('btn-host').addEventListener('click', startHosting);
    $('btn-join').addEventListener('click', () => showJoin(''));
    $('btn-closed-home').addEventListener('click', () => goHome());
    $('btn-rejoin').addEventListener('click', e => {
      const { code, name } = e.currentTarget.dataset;
      showJoin(code);
      $('join-name').value = name;
      join(code, name);
    });

    $('join-code').addEventListener('input', e => {
      e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    });
    $('join-form').addEventListener('submit', e => {
      e.preventDefault();
      const code = $('join-code').value.trim().toUpperCase();
      const name = $('join-name').value.trim();
      if (!/^[A-Z]{4}$/.test(code)) { $('join-error').textContent = 'Room codes are 4 letters.'; $('join-code').focus(); return; }
      if (!name) { $('join-error').textContent = 'Pick a name so others know who you are.'; $('join-name').focus(); return; }
      join(code, cleanName(name));
    });

    $('seg-difficulty').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      host.settings.difficulty = b.dataset.v; applySettings();
    });
    $('seg-length').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      host.settings.length = Number(b.dataset.v); applySettings();
    });
    $('cat-chips').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const cats = new Set(host.settings.categories);
      if (cats.has(b.dataset.v)) { if (cats.size === 1) { toast('Keep at least one category.'); return; } cats.delete(b.dataset.v); }
      else cats.add(b.dataset.v);
      host.settings.categories = CATEGORIES.map(c => c.key).filter(k => cats.has(k));
      applySettings();
    });
    $('host-plays').addEventListener('change', e => {
      host.settings.plays = e.target.checked;
      if (e.target.checked) host.game.addPlayer(HOST_KEY, hostName()); else host.game.removePlayer(HOST_KEY);
      applySettings();
    });
    $('host-name').addEventListener('change', () => {
      const n = hostName();
      store.set('bw-name', n);
      const g = host.game;
      if (g.hasPlayer(HOST_KEY)) { g.rename(HOST_KEY, n); broadcast(); }
    });
    $('btn-copy').addEventListener('click', async () => {
      if (!host?.net) return;
      try { await navigator.clipboard.writeText(inviteUrl(host.net.code)); toast('Invite link copied'); }
      catch { toast('Copy failed. Share the code instead: ' + host.net.code); }
    });
    $('btn-start').addEventListener('click', () => { if (host?.net) startGame(); });
    $('btn-next').addEventListener('click', hostNext);
    $('btn-board-next').addEventListener('click', hostNext);
    $('btn-again').addEventListener('click', () => startGame());
    $('btn-settings').addEventListener('click', () => { host.game.resetForReplay(); current = ''; broadcast(); });

    $('tiles').addEventListener('click', e => {
      const t = e.target.closest('.tile');
      if (!t || t.disabled || !lastState || lastState.phase !== 'question') return;
      const i = Number(t.dataset.i);
      view.picked = i;
      sound.play('tap');
      if (role === 'host') handleAnswer(HOST_KEY, i);
      else if (role === 'player') { player.net.answer(i, lastState.index); render(lastState, false); }
    });

    window.addEventListener('hashchange', () => { if (!role) route(); });
  }

  async function route() {
    const m = /^#([A-Za-z]{4})$/.exec(location.hash);
    if (!m) { show('home'); return; }
    const code = m[1].toUpperCase();
    let session = null;
    try { session = JSON.parse(tabStore.get('bw-session') || 'null'); } catch { /* ignore */ }
    showJoin(code);
    if (session && session.code === code && session.name && Date.now() - session.at < 6 * 3600 * 1000) {
      $('join-name').value = session.name;
      // Rejoin on our own only in the tab that owns that seat, not in a second tab.
      if (!session.key || session.key === await seatKey()) join(code, session.name);
    }
  }

  buildChips();
  bind();
  current = 'home';
  route();
}
