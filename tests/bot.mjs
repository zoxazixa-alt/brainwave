// Drives Brainwave games for the browser tests: a host screen, and phones that answer whatever their screen asks.
const sleep = ms => new Promise(r => setTimeout(r, ms));

export const screenOf = p => p.evaluate(() => [...document.querySelectorAll('section.screen')].find(s => !s.hidden)?.id || '?').catch(() => '?');

// Opens a room on the host page and applies the given settings. Returns the room code.
export async function openRoom(host, url, settings = {}) {
  await host.goto(url);
  await host.click('#btn-host');
  await host.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent), null, { timeout: 30000 });
  await configure(host, settings);
  return (await host.textContent('#room-code')).trim();
}

export async function configure(host, { qlang, difficulty, length, mode, pack, plays = false } = {}) {
  if (qlang) await host.click(`#seg-qlang [data-v="${qlang}"]`);
  if (difficulty) await host.click(`#seg-difficulty [data-v="${difficulty}"]`);
  if (length) await host.click(`#seg-length [data-v="${length}"]`);
  if (mode) await host.selectOption('#mode-select', mode);
  if (pack) await host.selectOption('#pack-select', pack);
  await host.evaluate(want => { const c = document.getElementById('host-plays'); if (c.checked !== want) c.click(); }, plays);
}

export async function join(phone, url, code, name) {
  await phone.goto(url + '#' + code);
  await phone.fill('#join-name', name);
  await phone.click('#btn-join-go');
  await phone.waitForSelector('#wait:not([hidden])', { timeout: 30000 });
}

// Starts the game (or the next one, from the final screen) and plays it to the final scores.
// Returns what the first phone was asked, in order: { text, cat, format, banner, image, imageLoaded } per question.
export async function playGame(host, phones, { timeoutMs = 240000 } = {}) {
  const from = await screenOf(host);
  if (from === 'final') await host.click('#btn-again');
  else await host.click('#btn-start');
  await host.waitForFunction(() => document.getElementById('final').hidden, null, { timeout: 10000 });
  const asked = new Map(), done = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await screenOf(host) === 'final') break;
    for (const [i, p] of phones.entries()) {
      const s = await screenOf(p);
      const st = await p.evaluate(() => {
        const vis = id => { const e = document.getElementById(id); return !!e && !e.hidden && e.offsetParent !== null; };
        return {
          n: document.getElementById('q-num')?.textContent, text: document.getElementById('q-text')?.textContent.trim(), cat: document.getElementById('q-cat')?.textContent,
          format: vis('question-format') ? document.getElementById('question-format').textContent : '',
          banner: vis('event-banner') ? document.getElementById('event-banner').textContent : '',
          revealed: vis('reveal'), order: vis('order-options'), estimate: vis('estimate-value'),
          wager: vis('wager-controls') && !document.getElementById('btn-wager').disabled,
          roll: vis('btn-roll') && !document.getElementById('btn-roll').disabled,
          votes: [...document.querySelectorAll('.vote-option')].filter(b => !b.disabled).length,
          image: vis('q-media') ? document.querySelector('#q-media img')?.getAttribute('src') || '' : '',
          imageLoaded: vis('q-media') && document.querySelector('#q-media img')?.naturalWidth > 0,
        };
      }).catch(() => ({}));
      if (i === 0 && s === 'play' && st.text && !asked.has(st.n)) asked.set(st.n, { text: st.text, cat: st.cat, format: st.format, banner: st.banner, image: st.image, imageLoaded: false });
      if (i === 0 && s === 'play' && asked.has(st.n) && st.imageLoaded) asked.get(st.n).imageLoaded = true;
      if (i === 0 && s === 'play' && st.banner && asked.has(st.n)) asked.get(st.n).banner ||= st.banner;
      const key = `${i}:${s}:${st.n}`;
      const once = k => (done.has(k) ? false : (done.add(k), true));
      try {
        if (s === 'vote' && st.votes && once(key + ':vote:' + Date.now() / 3000 | 0)) await p.click('.vote-option:not([disabled])', { timeout: 1500 });
        else if (s === 'wager' && st.wager && once(key + ':wager')) {
          await p.evaluate(() => { const r = document.getElementById('wager-range'); r.value = Math.floor(r.max / 2); r.dispatchEvent(new Event('input', { bubbles: true })); });
          await p.click('#btn-wager', { timeout: 1500 });
        } else if (s === 'dice' && st.roll && once(key + ':dice')) await p.click('#btn-roll', { timeout: 1500 });
        else if (s === 'play' && !st.revealed && st.text && once(key + ':answer')) {
          if (st.order) {
            const n = await p.$$eval('.order-option', b => b.length);
            for (let k = 0; k < n; k++) await p.click('.order-option:not(.selected) >> nth=0', { timeout: 1500 });
            await p.click('#btn-variant-submit', { timeout: 1500 });
          } else if (st.estimate) {
            await p.fill('#estimate-value', String(100 + i));
            await p.click('#btn-variant-submit', { timeout: 1500 });
          } else await p.click('#tiles .tile:not([disabled]):not(.eliminated-option)', { timeout: 1500 });
        }
      } catch { /* the screen moved on before the tap; the next pass looks again */ }
    }
    if (await screenOf(host) === 'board') await host.click('#btn-board-next', { timeout: 500 }).catch(() => {});
    await sleep(200);
  }
  if (await screenOf(host) !== 'final') throw new Error(`game did not reach the final scores in ${timeoutMs / 1000} s`);
  return [...asked.values()];
}
