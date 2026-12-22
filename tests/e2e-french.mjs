// End-to-end: screens in English or French per phone, questions in the room's language.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startServers, newPage, QUIZZ_FIXTURE } from './harness.mjs';
import { normalizeQuizz } from '../js/questions.js';
import { BANK_FR } from '../js/bank-fr.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const errors = [];
let step = 0;
const log = msg => console.log(`  ${++step}. ${msg}`);
const visible = (page, id, timeout = 15000) => page.waitForSelector(`#${id}:not([hidden])`, { timeout });
const slow = { countdown: 400, reveal: 60000, board: 60000 };
const FIX_TEXTS = new Set(JSON.parse(QUIZZ_FIXTURE).quizzes.map(normalizeQuizz).filter(Boolean).map(q => q.text));
const BANK_FR_TEXTS = new Set(BANK_FR.map(q => q.text));
const NBSP = '\u00a0';
// Words that would give away an English string on a French screen.
const ENGLISH = /\b(the|and|you|your|game|start|join|players|waiting|leaderboard|correct|ready|next|host|again|settings|answered)\b/i;

async function page(browser, servers, opts = {}) {
  const { page: p } = await newPage(browser, servers, { timing: slow, ...opts });
  p.on('pageerror', e => errors.push(e.message));
  return p;
}
async function openRoom(browser, servers, opts = {}) {
  const host = await page(browser, servers, { viewport: { width: 1280, height: 800 }, ...opts });
  await host.goto(servers.url);
  await host.click('#btn-host');
  await host.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent));
  return { host, code: await host.textContent('#room-code') };
}
async function join(p, servers, code, name, screen = 'wait') {
  await p.goto(servers.url + '#' + code);
  await p.fill('#join-name', name);
  await p.click('#btn-join-go');
  if (screen) await visible(p, screen);
  return p;
}
const text = (p, sel) => p.$eval(sel, e => e.textContent.trim());
const checked = (p, sel) => p.$eval(sel, e => e.getAttribute('aria-checked') === 'true');
async function untilText(p, sel, want, timeout = 8000) {
  await p.waitForFunction(([s, w]) => document.querySelector(s)?.textContent.trim() === w, [sel, want], { timeout })
    .catch(async () => assert.equal(await text(p, sel), want, sel));
}

// Every interface string a person can see or hear, minus game content (questions, answers,
// names, the room code) and the question services' names in the footer links.
function englishOn(p) {
  return p.evaluate(src => {
    const re = new RegExp(src, 'i');
    const content = '#q-text, .tile, #res-points, .foot a, .nm, .avatar, #room-code, #room-pill, #invite-url, #announce';
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      const el = n.parentElement;
      if (!el || el.closest(content) || el.closest('script, style') || !el.checkVisibility()) continue;
      if (re.test(n.nodeValue)) hits.push('text: ' + n.nodeValue.trim());
    }
    for (const el of document.querySelectorAll('*')) {
      if (el.closest(content)) continue;
      for (const a of ['title', 'aria-label', 'placeholder']) {
        const v = el.getAttribute(a);
        if (v && re.test(v)) hits.push(`${a}: ${v}`);
      }
      if (el.matches('meta[name=description]') && re.test(el.content)) hits.push('description: ' + el.content);
      for (const pseudo of ['::before', '::after']) {
        let c = getComputedStyle(el, pseudo).content;
        if (!c || c === 'none' || c === 'normal') continue;
        c = c.replace(/attr\(([\w-]+)\)/g, (m, name) => el.getAttribute(name) || '');
        if (re.test(c)) hits.push(`${pseudo}: ${c}`);
      }
    }
    if (re.test(document.title)) hits.push('title: ' + document.title);
    return hits;
  }, ENGLISH.source);
}
async function noEnglish(pages, where) {
  for (const [who, p] of pages) assert.deepEqual(await englishOn(p), [], `${who} on ${where}`);
}
const fits = async (p, where) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 360, `overflows on ${where}`);

const servers = await startServers({ port: 8989, peerPort: 9999 });
const browser = await chromium.launch();
const failures = [];
let scenarioNo = 0;
async function scenario(name, fn) {
  scenarioNo++;
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(String(scenarioNo))) return;
  console.log('Scenario: ' + name);
  try { await fn(); } catch (err) { failures.push(name); console.log('  FAIL: ' + err.message.split('\n').slice(0, 6).join('\n        ')); }
  for (const ctx of browser.contexts()) await ctx.close().catch(() => {});
}
try {
  await scenario('a French phone opens in French', async () => {
    const p = await page(browser, servers, { locale: 'fr-FR' });
    await p.goto(servers.url);
    assert.equal(await text(p, '#btn-host'), 'Organiser une partie');
    assert.equal(await p.getAttribute('html', 'lang'), 'fr');
    assert.match(await p.title(), /^Brainwave/);
    assert.equal(await text(p, '#btn-lang'), 'EN');
    log('a phone set to French shows the start screen in French');
  });

  await scenario('the EN/FR switch changes the screen and is remembered', async () => {
    const p = await page(browser, servers, { locale: 'en-US' });
    await p.goto(servers.url);
    assert.equal(await text(p, '#btn-host'), 'Host a game');
    assert.equal(await text(p, '#btn-lang'), 'FR');
    await p.click('#btn-lang');
    assert.equal(await text(p, '#btn-host'), 'Organiser une partie');
    assert.equal(await p.getAttribute('html', 'lang'), 'fr');
    await p.reload();
    assert.equal(await text(p, '#btn-host'), 'Organiser une partie');
    log('tapping FR switched an English phone to French, and it stayed French after a reload');
  });

  await scenario('French room, each phone in its own language', async () => {
    const { host, code } = await openRoom(browser, servers, { locale: 'fr-FR' });
    assert.equal(await checked(host, '#seg-qlang [data-v="fr"]'), true, 'French questions by default for a French host');
    const a = await join(await page(browser, servers, { locale: 'fr-FR' }), servers, code, 'Amélie');
    const b = await join(await page(browser, servers, { locale: 'en-US' }), servers, code, 'Ben');
    await untilText(a, '#wait-qlang', 'Questions en français');
    await untilText(b, '#wait-qlang', 'Questions in French');
    await host.click('#btn-start');
    await visible(a, 'play'); await visible(b, 'play');
    await a.waitForFunction(() => document.getElementById('q-text').textContent.length > 0);
    const qa = await text(a, '#q-text');
    assert.ok(FIX_TEXTS.has(qa), 'a French question from QuizzAPI: ' + qa);
    await b.waitForFunction(t => document.getElementById('q-text').textContent === t, qa);
    for (const sel of ['#q-text', '#tiles .tile span']) assert.equal(await b.getAttribute(sel, 'lang'), 'fr', sel + ' is marked French on an English screen');
    assert.equal(await b.getAttribute('html', 'lang'), 'en');
    assert.equal(await text(a, '#play-status'), 'Touche ta réponse');
    assert.equal(await text(b, '#play-status'), 'Tap your answer');
    await host.click('#btn-next');
    await a.waitForSelector('#reveal:not([hidden])');
    const fr = ['Bonne réponse', 'Temps écoulé', 'Raté', 'La réponse'];
    const title = (await text(a, '#res-title')).replace(NBSP + '!', '').replace(' !', '');
    assert.ok(fr.includes(title), 'French result title: ' + title);
    assert.equal(await a.isVisible('#fact'), false, 'no "Did you know?" for a question without a fact');
    log('a French and an English phone got the same French question, each with its own screen language');
  });

  await scenario('waiting screens follow the host\'s question language', async () => {
    const { host, code } = await openRoom(browser, servers, { locale: 'en-US' });
    assert.equal(await checked(host, '#seg-qlang [data-v="en"]'), true);
    const p = await join(await page(browser, servers), servers, code, 'Pat');
    await untilText(p, '#wait-qlang', 'Questions in English');
    await host.click('#seg-qlang [data-v="fr"]');
    await untilText(p, '#wait-qlang', 'Questions in French');
    host.on('dialog', d => d.accept());
    await host.reload();
    await host.click('#btn-host');
    await host.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent));
    assert.equal(await checked(host, '#seg-qlang [data-v="fr"]'), true, 'kept after a reload');
    log('the phone saw the question language change, and the host\'s choice survived a reload');
  });

  await scenario('language switch mid-question keeps the pick', async () => {
    const { host, code } = await openRoom(browser, servers);
    const p = await join(await page(browser, servers), servers, code, 'Pia');
    await host.click('#btn-start');
    await visible(p, 'play');
    await p.waitForSelector('.tile[data-i="2"]:not([disabled])');
    await p.click('.tile[data-i="2"]');
    await p.waitForSelector('.tile[data-i="2"].picked');
    const q = await text(p, '#q-text');
    assert.equal(await text(p, '#play-status'), 'Locked in. Waiting for the others…');
    const before = Number(await text(p, '#ring-num'));
    await p.click('#btn-lang');
    assert.equal(await text(p, '#play-status'), 'Réponse validée. On attend les autres…');
    assert.equal(await p.$$eval('.tile.picked', els => els.map(e => e.dataset.i).join()), '2');
    assert.equal(await text(p, '#q-text'), q, 'the question stays in the room\'s language');
    await p.waitForTimeout(1300);
    const after = Number(await text(p, '#ring-num'));
    assert.ok(after < before && after > 0, `timer kept running: ${before} → ${after}`);
    log('switching to French mid-question kept the picked answer and the running timer');
  });

  await scenario('language switch before answering keeps the timer in step with the host', async () => {
    const { host, code } = await openRoom(browser, servers);
    const p = await join(await page(browser, servers), servers, code, 'Pia');
    await join(await page(browser, servers), servers, code, 'Quinn');
    await host.click('#btn-start');
    await visible(p, 'play');
    await p.waitForSelector('.tile[data-i="0"]:not([disabled])');
    await p.waitForTimeout(5000); // no one answers, so the phone's last snapshot is 5 s old
    await p.click('#btn-lang');
    await p.waitForTimeout(300);
    const [ph, ho] = [Number(await text(p, '#ring-num')), Number(await text(host, '#ring-num'))];
    assert.ok(Math.abs(ph - ho) <= 1, `phone timer ${ph} vs host ${ho}`);
    log('switching language before answering left the phone timer in step with the host');
  });

  await scenario('French room with QuizzAPI down uses French built-ins', async () => {
    const { host } = await openRoom(browser, servers, { locale: 'fr-FR', quizz: 'down' });
    await host.click('#btn-start');
    await visible(host, 'play');
    await host.waitForFunction(() => document.getElementById('q-text').textContent.length > 0);
    const q = await text(host, '#q-text');
    assert.ok(BANK_FR_TEXTS.has(q), 'a French built-in question: ' + q);
    assert.match(await text(host, '#toast'), /questions intégrées/);
    log('with QuizzAPI unreachable the French room used French built-in questions, and said so in French');
  });

  await scenario('no English on French screens', async () => {
    const { host, code } = await openRoom(browser, servers, { locale: 'fr-FR' });
    const p = await join(await page(browser, servers, { locale: 'fr-FR' }), servers, code, 'Amélie');
    const both = [['host', host], ['phone', p]];
    await host.waitForFunction(() => document.querySelectorAll('#lobby-players li').length === 2);
    await noEnglish(both, 'lobby / waiting');
    await host.click('#btn-start');
    await visible(p, 'starting');
    await noEnglish(both, 'countdown');
    for (let i = 1; i <= 10; i++) {
      await visible(p, 'play');
      await p.waitForFunction(n => document.getElementById('q-num').textContent.startsWith(n + ' /'), i);
      if (i === 1) await noEnglish(both, 'question');
      await host.click('#btn-next');
      await p.waitForSelector('#reveal:not([hidden])');
      if (i === 1) await noEnglish(both, 'reveal');
      await host.click('#btn-next');
      if (i === 10) break;
      await visible(p, 'board');
      if (i === 1) await noEnglish(both, 'leaderboard');
      await host.click('#btn-board-next');
    }
    await visible(p, 'final'); await visible(host, 'final');
    await noEnglish(both, 'final scores');
    log('lobby, countdown, question, reveal, leaderboard and final scores had no English, on host and phone');
  });

  await scenario('no French screen overflows a 360px phone', async () => {
    const { host, code } = await openRoom(browser, servers, { locale: 'fr-FR' });
    const p = await page(browser, servers, { locale: 'fr-FR', viewport: { width: 360, height: 740 } });
    await p.goto(servers.url + '#' + code);
    await fits(p, 'join');
    await join(p, servers, code, 'Maximilienne');
    await fits(p, 'waiting');
    await host.click('#btn-start');
    await visible(p, 'play');
    await p.waitForFunction(() => document.getElementById('q-text').textContent.length > 0);
    await fits(p, 'question');
    await host.click('#btn-next');
    await p.waitForSelector('#reveal:not([hidden])');
    await fits(p, 'reveal');
    await host.click('#btn-next');
    await visible(p, 'board');
    await fits(p, 'leaderboard');
    log('join, waiting, question, reveal and leaderboard all fit a 360px-wide phone in French');
  });
} finally {
  await browser.close();
  await servers.close();
}
if (errors.length) { console.log('Page errors:\n  ' + errors.join('\n  ')); failures.push('page errors'); }
if (failures.length) { console.log(`\nFAILED: ${failures.length} — ${failures.join('; ')}`); process.exit(1); }
console.log('\nAll French scenarios passed.');
process.exit(0);
