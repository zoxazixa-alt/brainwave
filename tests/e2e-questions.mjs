// Browser tests for the question file (questions.csv) and for questions not coming back.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServers, newPage, FIXTURE } from './harness.mjs';
import { openRoom, join, playGame, screenOf } from './bot.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const CSV = readFileSync(new URL('../questions.csv', import.meta.url), 'utf8');
const HEADER = CSV.split('\n')[0];
const flat = s => s.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const IN_FILE = flat(CSV.replace(/""/g, '"'));

const servers = await startServers({ port: 8484, peerPort: 9494 });
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
const browser = await chromium.launch({ proxy });
const errors = [];
let step = 0;
const ok = msg => console.log(`  ${++step}. ${msg}`);
// ONLY=<words> runs just the scenarios whose name matches.
const only = process.env.ONLY ? new RegExp(process.env.ONLY, 'i') : null;
const scenario = name => { if (only && !only.test(name)) return false; step = 0; console.log(`\nScenario: ${name}`); return true; };

async function page(opts = {}, csv) {
  const made = await newPage(browser, servers, { timing: { countdown: 600, reveal: 700, board: 700 }, ...opts });
  if (csv !== undefined) {
    await made.context.route('**/questions.csv', r => csv === null
      ? r.fulfill({ status: 404, body: 'not found' })
      : r.fulfill({ status: 200, contentType: 'text/csv', body: csv }));
  }
  made.page.on('pageerror', e => errors.push(e.message));
  return made;
}
const tableStatus = host => host.waitForFunction(() => {
  const t = document.getElementById('table-status')?.textContent || '';
  return /\d/.test(t) || /questions\.csv/.test(t) ? t : false;
}, null, { timeout: 15000 }).then(h => h.jsonValue());

async function room(hostOpts, settings, csv, phoneCount = 1, phoneOpts = hostOpts) {
  const { page: host, context } = await page({ ...hostOpts, viewport: { width: 1280, height: 800 } }, csv);
  const code = await openRoom(host, servers.url, settings);
  const phones = [];
  for (let i = 0; i < phoneCount; i++) {
    const { page: p } = await page(phoneOpts, csv);
    await join(p, servers.url, code, ['Ada', 'Bo', 'Cy', 'Dee', 'Eli', 'Flo', 'Gus', 'Hana'][i]);
    phones.push(p);
  }
  await host.waitForFunction(n => document.querySelectorAll('#lobby-players li').length >= n, phoneCount);
  return { host, phones, context, code, close: async () => { await host.context().close(); for (const p of phones) await p.context().close(); } };
}

try {
  if (scenario('the game reads its questions from questions.csv')) {
    const r = await room({ api: 'down', quizz: 'down' }, { qlang: 'en', difficulty: 'easy', length: '10' });
    const status = await tableStatus(r.host);
    const loaded = Number(/(\d+) questions/.exec(status)?.[1]);
    assert.ok(loaded > 600, `host sees how many questions were loaded: "${status}"`);
    assert.doesNotMatch(status, /skipped/, `every line of the real file is used: "${status}"`);
    ok(`host sees "${status}"`);
    const asked = await playGame(r.host, r.phones);
    assert.equal(asked.length, 10, 'ten questions played');
    for (const q of asked) assert.ok(IN_FILE.includes(flat(q.text)), `question is a row of questions.csv: ${q.text}`);
    ok('an English game with no online questions plays 10 questions, all from questions.csv');
    await r.close();
    const f = await room({ api: 'down', quizz: 'down', locale: 'fr-FR' }, { qlang: 'fr', difficulty: 'medium', length: '10' });
    await tableStatus(f.host);
    const askedFr = await playGame(f.host, f.phones);
    for (const q of askedFr) assert.ok(IN_FILE.includes(flat(q.text)), `French question is a row of questions.csv: ${q.text}`);
    ok('a French game does the same, in French');
    await f.close();
  }

  if (scenario('rows the game cannot use are skipped and named to the host')) {
    const csv = [HEADER,
      'en,easy,Science,,choice,Good question one?,A1,B1,C1,D1,,',
      'en,facile,Sciences,,choix,Good question two?,A2,B2,C2,D2,,',
      'en,très dur,Science,,choix,Bad level?,A,B,C,D,,',
      'en,facile,Science,,choix,No wrong answers?,A,,,,,',
      'en,facile,Science,,estimation,How many?,lots,,,,,',
      'en,facile,Science,,choix,"Quote never closed?,A,B,C,D,,',
      'en,facile,Science,,choix,Good question after it?,A3,B3,C3,D3,,',
      ''].join('\n');
    const r = await room({}, { qlang: 'en', difficulty: 'easy', length: '10' }, csv);
    const status = await tableStatus(r.host);
    assert.match(status, /\b3 questions\b/, `three good rows loaded, one of them after a broken quote: "${status}"`);
    for (const line of ['4', '5', '6', '7']) assert.match(status, new RegExp(`\\b${line}\\b`), `line ${line} is named: "${status}"`);
    ok(`host sees "${status}"`);
    const asked = await playGame(r.host, r.phones);
    assert.equal(asked.length, 10, 'the game still plays');
    ok('the game still plays, with online questions');
    await r.close();
  }

  if (scenario('without questions.csv the game still plays with online questions')) {
    const r = await room({}, { qlang: 'en', difficulty: 'easy', length: '10' }, null);
    const status = await tableStatus(r.host);
    assert.match(status, /questions\.csv/, `host is told the file is missing: "${status}"`);
    ok(`host sees "${status}"`);
    const asked = await playGame(r.host, r.phones);
    assert.equal(asked.length, 10, 'ten questions played');
    ok('a game of 10 online questions plays');
    await r.context.unroute('**/questions.csv');
    await playGame(r.host, r.phones);
    await r.host.click('#btn-settings');
    const back = await r.host.waitForFunction(() => /\d+ questions loaded/.test(document.getElementById('table-status').textContent) && document.getElementById('table-status').textContent, null, { timeout: 15000 }).then(h => h.jsonValue());
    ok(`once the file is back, the next game reads it: "${back}"`);
    await r.close();
  }

  if (scenario('a file saved by a French spreadsheet (semicolons, Windows accents) or with tabs is read')) {
    const rows = [HEADER.replace(/,/g, ';'),
      'fr;facile;Géographie;;choix;Où se trouve le Mont-Saint-Michel ?;En Normandie;En Provence;En Alsace;En Corse;;Il est à la limite de la Bretagne.',
      'fr;facile;Histoire;;choix;"Qui a dit « Je pense, donc je suis » ?";Descartes;Voltaire;Rousseau;Pascal;;'];
    const cp1252 = Buffer.from(rows.join('\r\n'), 'latin1');
    const r = await room({ api: 'down', quizz: 'down', locale: 'fr-FR' }, { qlang: 'fr', difficulty: 'easy', length: '10' }, cp1252);
    const status = await tableStatus(r.host);
    assert.match(status, /\b2 questions\b/, `semicolon file read: "${status}"`);
    ok(`semicolons and Windows accents: "${status}"`);
    const asked = await playGame(r.host, r.phones);
    assert.ok(asked.some(q => flat(q.text) === 'Où se trouve le Mont-Saint-Michel ?'), `accents survive: ${asked.map(q => q.text).join(' | ')}`);
    ok('the phone shows "Où se trouve le Mont-Saint-Michel ?" with its accents');
    await r.close();
    const tabs = '\ufeff' + [HEADER.replace(/,/g, '\t'), 'en\teasy\tScience\t\tchoice\tTab question?\tA\tB\tC\tD\t\t'].join('\n');
    const t = await room({}, { qlang: 'en' }, tabs);
    assert.match(await tableStatus(t.host), /\b1 question\b/, 'tab-separated file read');
    ok('a tab-separated file is read too');
    await t.close();
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from([HEADER.replace(/,/g, '\t'), 'fr\tfacile\tHistoire\t\tchoix\tQui était « le Roi-Soleil » ?\tLouis XIV\tLouis XIII\tHenri IV\tLouis XVI\t\t'].join('\r\n'), 'utf16le')]);
    const u = await room({}, { qlang: 'fr' }, utf16);
    assert.match(await tableStatus(u.host), /\b1 question\b/, 'UTF-16 file read');
    ok('a file saved by Excel as "Unicode text" (UTF-16) is read too');
    await u.close();
  }

  if (scenario('"put in order" and "estimate" questions are not asked twice, and there is no lightning round')) {
    // Only four easy order/estimate questions in English, so they run out in the second game.
    const lines = CSV.trim().split('\n');
    const formats = lines.filter(l => /^en,facile,[^,]*,,(ordre|estimation),/.test(l)).slice(0, 4);
    const csv = [HEADER, ...lines.slice(1).filter(l => /,choix,/.test(l)), ...formats].join('\n');
    const r = await room({}, { qlang: 'en', difficulty: 'easy', length: '10' }, csv);
    const games = [];
    for (let g = 0; g < 3; g++) games.push(await playGame(r.host, r.phones));
    const all = games.flat();
    const texts = all.map(q => flat(q.text));
    const twice = texts.filter((x, i) => texts.indexOf(x) !== i);
    assert.deepEqual(twice, [], 'no question is asked twice in three games');
    const fmts = games.map(g => g.filter(q => q.format).length);
    assert.equal(fmts.reduce((a, b) => a + b, 0), 4, `the four order/estimate questions are each played once: ${fmts}`);
    ok(`three games, ${all.length} questions, none twice; order/estimate per game: ${fmts.join(', ')}`);
    const banners = [...new Set(all.map(q => q.banner).filter(Boolean))];
    assert.ok(!banners.some(b => /lightning|éclair/i.test(b)), `no lightning round: ${banners.join(' | ')}`);
    ok(`special rounds seen: ${banners.join(' | ') || 'none'}; no lightning round`);
    assert.ok(await r.host.$('#mode-select option[value="blitz"]'), 'the Blitz (Éclair) mode is still offered');
    ok('the Blitz (Éclair) game mode is still offered');
    await r.close();
  }

  if (scenario('a one-category pack that runs out is topped up with online questions of that category')) {
    const lines = CSV.trim().split('\n');
    const pack = lines.filter(l => /^en,[^,]*,Musique,Légendes de la musique,choix,/.test(l)).slice(0, 4);
    const csv = [HEADER, ...pack].join('\n');
    const music = Array.from({ length: 30 }, (_, i) => ({ category: 'music', id: `music-test-${i}`, correctAnswer: `Right ${i}`,
      incorrectAnswers: [`Wrong ${i}a`, `Wrong ${i}b`, `Wrong ${i}c`], question: { text: `Made-up music question number ${i}?` }, type: 'text_choice', difficulty: 'easy' }));
    const r = await room({ api: 'none' }, { qlang: 'en', difficulty: 'easy', length: '10', pack: 'music' }, csv);
    await r.context.route('https://the-trivia-api.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(music) }));
    const games = [await playGame(r.host, r.phones), await playGame(r.host, r.phones)];
    assert.deepEqual(games.map(g => g.length), [10, 10], 'both games have 10 questions');
    const texts = games.flat().map(q => flat(q.text));
    assert.equal(new Set(texts).size, 20, 'no question twice in two games');
    // A mystery-category round hides the category on purpose.
    assert.ok(games.flat().every(q => q.cat === 'Music' || q.cat === 'Mystery category'), `all questions are music: ${[...new Set(games.flat().map(q => q.cat))]}`);
    ok(`two games of the music pack: the pack's 4 questions, then ${20 - 4} online music questions, none twice`);
    await r.close();
  }

  if (scenario("a phone's questions are not asked again when someone else hosts")) {
    const rows = Array.from({ length: 20 }, (_, i) => `en,facile,Sciences,,choix,Shared memory question ${i + 1}?,Yes ${i},No ${i}a,No ${i}b,No ${i}c,,`);
    const csv = [HEADER, ...rows].join('\n');
    const opts = { api: 'down', quizz: 'down' };
    const first = await room(opts, { qlang: 'en', difficulty: 'easy', length: '10' }, csv);
    const game1 = (await playGame(first.host, first.phones)).map(q => flat(q.text));
    const phone = first.phones[0];
    await first.host.context().close();
    ok(`game 1, hosted on one screen: ${game1.length} questions`);
    const { page: host2 } = await page({ ...opts, viewport: { width: 1280, height: 800 } }, csv);
    const code2 = await openRoom(host2, servers.url, { qlang: 'en', difficulty: 'easy', length: '10' });
    await phone.goto('about:blank'); // the friend opens the new invite link
    await join(phone, servers.url, code2, 'Ada');
    await host2.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 1);
    const game2 = (await playGame(host2, [phone])).map(q => flat(q.text));
    const again = game2.filter(x => game1.includes(x));
    assert.deepEqual(again, [], 'the new host avoids what the phone already had');
    ok(`game 2, hosted on another screen with the same phone: ${game2.length} questions, none from game 1`);
    await host2.context().close(); await phone.context().close();
  }

  if (scenario('a Logic category: puzzles and pictures from questions.csv, in every game')) {
    const head = HEADER.endsWith(',Image') ? HEADER : HEADER + ',Image';
    const csv = [head,
      'en,facile,Logique,,choix,How many triangles are in this picture?,3,4,5,6,,,test-tri-1.svg',
      'en,facile,Logique,,choix,How many triangles are in this picture?,5,4,6,7,,,images/test-tri-2.svg',
      'en,facile,Logique,,choix,What comes after 2 4 6 8?,10,12,9,16,,,',
      'en,facile,Logique,,choix,A picture with a bad name?,1,2,3,4,,,../secret.svg',
      'en,facile,Logique,,choix,A picture that is not there?,1,2,3,4,,,not-there.svg',
      'fr,facile,Logique,,choix,Combien de triangles vois-tu ?,3,4,5,6,,,test-tri-1.svg',
      'fr,facile,Logique,,choix,Combien de triangles vois-tu ?,5,4,6,7,,,test-tri-2.svg',
      'fr,facile,Logique,,choix,Combien de triangles vois-tu ?,8,6,7,9,,,test-tri-3.svg',
    ].join('\n');
    const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path d="M2 38 20 2 38 38z" fill="none" stroke="#fff"/></svg>';
    const online = [];
    const prepare = async ({ context }) => {
      await context.route('**/images/**', r => /\/images\/test-tri-\d\.svg$/.test(new URL(r.request().url()).pathname)
        ? r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG }) : r.fulfill({ status: 404, body: 'not found' }));
      await context.route('https://the-trivia-api.com/**', r => { online.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: FIXTURE }); });
    };
    const opts = { api: 'none', quizz: 'fixture' };
    const hostMade = await page({ ...opts, viewport: { width: 1280, height: 800 } }, csv);
    await prepare(hostMade);
    // A host who saved settings before the category existed, with every category on.
    const before = ['general_knowledge', 'history', 'geography', 'science', 'arts_and_literature', 'film_and_tv', 'music', 'sport_and_leisure', 'food_and_drink', 'society_and_culture'];
    await hostMade.context.addInitScript(cats => { if (!sessionStorage.getItem('t-set')) { localStorage.setItem('bw-settings', JSON.stringify({ categories: cats, pack: 'all' })); sessionStorage.setItem('t-set', '1'); } }, before);
    const host = hostMade.page;
    const code = await openRoom(host, servers.url, { qlang: 'en', difficulty: 'easy', length: '10' });
    const status = await tableStatus(host);
    assert.match(status, /\b6 questions\b/, `six good rows: "${status}"`);
    assert.match(status, /line 5 \([^)]*picture/i, `a bad picture name is named: "${status}"`);
    assert.match(status, /line 6 \([^)]*picture[^)]*not found/i, `a missing picture is named: "${status}"`);
    ok(`host sees "${status}"`);
    assert.equal(await host.getAttribute('#cat-chips [data-v="logic"]', 'aria-pressed'), 'true', 'Logic is on for a host whose saved settings had every category');
    assert.equal(await host.textContent('#cat-chips [data-v="logic"]'), 'Logic & Puzzles');
    ok('the Logic & Puzzles category is there, and on');
    const phoneMade = await page(opts, csv);
    await prepare(phoneMade);
    const phone = phoneMade.page;
    await join(phone, servers.url, code, 'Ada');
    await host.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 1);
    const asked = await playGame(host, [phone]);
    assert.equal(asked.length, 10, 'ten questions');
    const logic = asked.filter(q => q.image.includes('test-tri') || /2 4 6 8/.test(q.text));
    assert.ok(logic.length >= 1, `a game with every category has a logic question: ${asked.map(q => q.cat)}`);
    assert.ok(online.length > 0 && online.every(u => !/logic/.test(u)), `online questions are never asked for the Logic category: ${online}`);
    ok(`an English game with every category: ${logic.length} logic question(s) among 10, online service never asked for Logic`);
    const pictured = asked.filter(q => q.image);
    if (pictured.length) {
      assert.ok(pictured.every(q => /^images\/test-tri-\d\.svg$/.test(q.image) && q.imageLoaded), `pictures show on the phone: ${JSON.stringify(pictured)}`);
      ok(`the phone shows the picture: ${pictured.map(q => q.image)}`);
    }
    await host.click('#btn-settings');
    await host.waitForSelector('#seg-qlang [data-v="fr"]', { state: 'visible' });
    await host.click('#seg-qlang [data-v="fr"]');
    const french = await playGame(host, [phone]);
    assert.ok(french.some(q => q.image.includes('test-tri')), `a French game with every category has a logic question: ${french.map(q => q.text)}`);
    ok('a French game with every category has its logic question too');
    await host.click('#btn-settings');
    await host.waitForSelector('#cat-chips [data-v="logic"]', { state: 'visible' });
    for (const key of before) await host.click(`#cat-chips [data-v="${key}"]`);
    const calls = online.length;
    const onlyLogic = await playGame(host, [phone]);
    assert.equal(onlyLogic.length, 3, `a French game of Logic alone plays its 3 questions: ${onlyLogic.map(q => q.text)}`);
    assert.equal(new Set(onlyLogic.map(q => q.image)).size, 3, 'three pictures with the same wording are three different questions');
    assert.ok(onlyLogic.every(q => q.imageLoaded), 'every picture shows');
    assert.equal(online.length, calls, 'no online call for a Logic-only game');
    ok('a French game of Logic alone: its 3 picture questions, all shown');
    await host.context().close(); await phone.context().close();
  }

  if (scenario('the Logic question is kept when order and estimate questions are mixed in')) {
    const logicTexts = new Set(CSV.split('\n').filter(l => /^en,facile,Logique,/.test(l)).map(l => flat(l.split(',')[5])));
    const r = await room({ api: 'fixture', quizz: 'fixture' }, { qlang: 'en', difficulty: 'easy', length: '10' }, undefined, 1, { api: 'fixture', quizz: 'fixture' });
    // The same "random" draws every time: without care, the logic question is the one the mix drops.
    await r.host.evaluate(() => { Math.random = () => 0; });
    const asked = await playGame(r.host, r.phones);
    assert.equal(asked.length, 10, 'ten questions');
    const formats = asked.filter(q => q.format).length;
    assert.ok(formats > 0, 'order or estimate questions were mixed in');
    assert.ok(asked.some(q => logicTexts.has(flat(q.text))), `the logic question is still there: ${asked.map(q => q.text)}`);
    ok(`${formats} order/estimate questions mixed in, and the logic question kept`);
    await r.close();
  }

  if (scenario('six players: all in view in the lobby, and a Team Battle game with all six')) {
    const r = await room({ api: 'fixture', quizz: 'fixture' }, { qlang: 'fr', difficulty: 'easy', length: '10', mode: 'team' }, undefined, 6);
    // Every name in the lobby list, with no scrolling inside it: on a laptop, on a TV and on a phone hosting.
    const inView = () => r.host.evaluate(() => {
      const list = document.getElementById('lobby-players'), box = list.getBoundingClientRect();
      const rows = [...list.children].map(li => li.getBoundingClientRect());
      const start = document.getElementById('btn-start').getBoundingClientRect();
      return { rows: rows.length, inList: rows.filter(b => b.top >= box.top - 1 && b.bottom <= box.bottom + 1).length,
        onScreen: rows.filter(b => b.top >= 0 && b.bottom <= innerHeight).length, startOnScreen: start.bottom <= innerHeight };
    });
    for (const [name, size, onScreen] of [['laptop', { width: 1366, height: 650 }, true], ['TV', { width: 1280, height: 720 }, true], ['phone', { width: 390, height: 844 }, false]]) {
      await r.host.setViewportSize(size);
      await r.host.evaluate(() => scrollTo(0, 0));
      await r.host.waitForTimeout(150);
      const v = await inView();
      assert.equal(v.rows, 6, `six players in the lobby (${name})`);
      assert.equal(v.inList, 6, `all six names show without scrolling the list (${name}): ${JSON.stringify(v)}`);
      if (onScreen) assert.ok(v.onScreen === 6 && v.startOnScreen, `all six names and the start button fit on the ${name} screen: ${JSON.stringify(v)}`);
    }
    ok('all six names show in the lobby on a laptop, a TV and a phone');
    await r.host.setViewportSize({ width: 1280, height: 800 });
    const asked = await playGame(r.host, r.phones);
    assert.equal(asked.length, 10, 'ten questions');
    const end = await r.host.evaluate(() => ({ ranks: document.getElementById('final-ranks').children.length,
      teams: [...document.querySelectorAll('#team-final > div')].map(d => d.textContent.trim()) }));
    assert.equal(end.ranks, 6, 'six players on the final scores');
    assert.equal(end.teams.length, 2, `two team totals: ${end.teams}`);
    const screens = await Promise.all(r.phones.map(p => p.evaluate(() => [...document.querySelectorAll('section.screen')].find(s => !s.hidden)?.id)));
    assert.deepEqual(screens, Array(6).fill('final'), 'every phone reaches the final scores');
    ok(`a Team Battle game with six phones: 10 questions, ${end.teams.join(' vs ')}, six on the final scores`);
    await r.close();
  }

  assert.deepEqual(errors, [], 'no page errors');
  console.log('\nE2E QUESTIONS PASS');
} catch (e) {
  console.log(`\nE2E QUESTIONS FAIL at step ${step + 1}\n`, e);
  if (errors.length) console.log('page errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  await servers.close();
  process.exit(process.exitCode ?? 0);
}
