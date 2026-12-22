// End-to-end: a host and two phones play a full game over a local PeerJS server.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startServers, newPage, FIXTURE } from './harness.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const CORRECT = new Map(JSON.parse(FIXTURE).map(q => [q.question.text, q.correctAnswer]));
const errors = [];
let step = 0;
const log = msg => console.log(`  ${++step}. ${msg}`);

async function tileIndex(page, wantCorrect) {
  const text = await page.textContent('#q-text');
  const answer = CORRECT.get(text);
  assert.ok(answer, 'question comes from the fixture: ' + text);
  const labels = await page.$$eval('#tiles .tile span', els => els.map(e => e.textContent));
  const right = labels.indexOf(answer);
  assert.ok(right >= 0, 'correct answer is on a tile');
  return wantCorrect ? right : (right + 1) % 4;
}
const visible = (page, id, timeout = 15000) => page.waitForSelector(`#${id}:not([hidden])`, { timeout });

const servers = await startServers();
const browser = await chromium.launch();
const watch = page => page.on('pageerror', e => errors.push(e.message));
try {
  console.log('Scenario: full game with three players');
  const slow = { countdown: 400, reveal: 60000, board: 60000 };
  const { page: host } = await newPage(browser, servers, { viewport: { width: 1280, height: 800 }, timing: slow });
  const { page: ada } = await newPage(browser, servers, { timing: slow });
  const { page: ben } = await newPage(browser, servers, { timing: slow });
  [host, ada, ben].forEach(watch);

  await host.goto(servers.url);
  await host.click('#btn-host');
  await host.fill('#host-name', 'Maya');
  await host.locator('#host-name').dispatchEvent('change');
  await host.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent));
  const code = await host.textContent('#room-code');
  assert.notEqual(code, 'ZZZZ');
  await host.click('#seg-difficulty [data-v="easy"]');
  log(`host opened room ${code} and picked Easy`);

  for (const [page, name] of [[ada, 'Ada'], [ben, 'Ben']]) {
    await page.goto(servers.url + '#' + code);
    await page.fill('#join-name', name);
    await page.click('#btn-join-go');
    await visible(page, 'wait');
  }
  await host.waitForFunction(() => document.querySelectorAll('#lobby-players .player').length === 3);
  const names = await host.$$eval('#lobby-players .player .nm', els => els.map(e => e.textContent));
  assert.deepEqual(names.sort(), ['Ada', 'Ben', 'Maya']);
  assert.match(await ada.textContent('#wait-text'), /Easy · 10 questions/);
  log('Ada and Ben joined; host lists all three; phones see Easy · 10 questions');

  await host.click('#btn-start');
  await Promise.all([visible(host, 'play'), visible(ada, 'play'), visible(ben, 'play')]);
  const qText = await host.textContent('#q-text');
  assert.equal(await ada.textContent('#q-text'), qText);
  assert.equal(await ben.textContent('#q-text'), qText);
  assert.equal(await ada.textContent('#q-num'), '1 / 10');
  log('all three screens show question 1 with the same text');

  await ada.click(`.tile[data-i="${await tileIndex(ada, true)}"]`);
  assert.equal(await ada.locator('#tiles').evaluate(e => e.classList.contains('locked')), true);
  await ben.click(`.tile[data-i="${await tileIndex(ben, false)}"]`);
  await host.click(`.tile[data-i="${await tileIndex(host, false)}"]`);
  await Promise.all([visible(ada, 'reveal'), visible(ben, 'reveal')]);
  const adaPts = Number((await ada.textContent('#res-points')).replace(/[^0-9]/g, ''));
  assert.ok(adaPts > 500, 'Ada scored for a fast right answer: ' + adaPts);
  assert.equal(await ben.textContent('#res-points'), '+0');
  assert.equal(await ada.textContent('#res-title'), 'Correct!');
  assert.equal(await ben.textContent('#res-title'), 'Not quite');
  log(`everyone answered, so the reveal came early: Ada +${adaPts}, Ben +0`);

  await host.click('#btn-next');
  await visible(ada, 'board');
  await ada.waitForTimeout(1200);
  const before = await ada.textContent('#ranks li.me .sc');
  assert.equal(before.replace(/[^0-9]/g, ''), String(adaPts));
  await ada.reload();
  await visible(ada, 'board');
  await ada.waitForTimeout(1200);
  assert.equal(await ada.textContent('#ranks li.me .sc'), before);
  assert.equal(await host.$$eval('#ranks li', els => els.length), 3, 'no duplicate player after reload');
  log(`Ada reloaded on the leaderboard and came back with her ${before} points`);

  for (let i = 2; i <= 10; i++) {
    await host.click('#btn-board-next');
    await ada.waitForFunction(n => document.getElementById('q-num').textContent === n + ' / 10' && !document.getElementById('play').hidden, i);
    await ada.click(`.tile[data-i="${await tileIndex(ada, true)}"]`);
    await host.click('#btn-next');
    await visible(host, 'reveal');
    await host.click('#btn-next');
    if (i < 10) await visible(host, 'board');
  }
  await Promise.all([visible(host, 'final'), visible(ada, 'final'), visible(ben, 'final')]);
  assert.equal(await ada.textContent('#final-title'), 'You win!');
  assert.equal(await host.isVisible('#btn-again'), true);
  assert.equal(await ada.isVisible('#btn-again'), false);
  log('game reached the final podium after 10 questions; Ada won');

  await host.click('#btn-again');
  await visible(ada, 'play', 20000);
  assert.equal(await ada.textContent('#q-num'), '1 / 10');
  const replayQ = await ada.textContent('#q-text');
  assert.notEqual(replayQ, qText, 'play again uses fresh questions');
  log('Play again started a new round with a different first question');

  const crashAt = Date.now();
  const cdp = await host.context().newCDPSession(host);
  cdp.send('Page.crash').catch(() => {});
  // Phones keep trying to get back in for 45 s after the host goes silent, then give up.
  await Promise.all([visible(ada, 'closed', 75000), visible(ben, 'closed', 75000)]);
  assert.equal(await ada.textContent('#closed-title'), 'Lost connection to the game');
  assert.equal(await ada.isVisible('#btn-rejoin'), true, 'a lost phone is offered Rejoin');
  log(`host page crashed; phones gave up after ${((Date.now() - crashAt) / 1000).toFixed(1)} s and offered Rejoin`);

  console.log('Scenario: host closes the tab normally');
  const { page: host2 } = await newPage(browser, servers, { viewport: { width: 1280, height: 800 } });
  const { page: cy } = await newPage(browser, servers);
  [host2, cy].forEach(watch);
  await host2.goto(servers.url);
  await host2.click('#btn-host');
  await host2.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent));
  const code2 = await host2.textContent('#room-code');
  await cy.goto(servers.url + '#' + code2);
  await cy.fill('#join-name', 'Cy');
  await cy.click('#btn-join-go');
  await visible(cy, 'wait');
  const closedAt = Date.now();
  await host2.close();
  await visible(cy, 'closed', 6000);
  assert.equal(await cy.textContent('#closed-title'), 'The host ended the game');
  assert.equal(await cy.isVisible('#btn-rejoin'), false, 'no Rejoin when the host ended it');
  log(`host closed the tab; the phone showed "The host ended the game" after ${((Date.now() - closedAt) / 1000).toFixed(1)} s`);

  console.log('Scenario: wrong room code');
  const { page: lost } = await newPage(browser, servers);
  watch(lost);
  await lost.goto(servers.url);
  await lost.click('#btn-join');
  await lost.fill('#join-code', 'zzzz');
  await lost.fill('#join-name', 'Lost');
  const t0 = Date.now();
  await lost.click('#btn-join-go');
  await lost.waitForFunction(() => /No game found/.test(document.getElementById('join-error').textContent), null, { timeout: 12000 });
  log(`unknown code ZZZZ showed "No game found" after ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  console.log('Scenario: question service down');
  const { page: solo } = await newPage(browser, servers, { api: 'down', viewport: { width: 1280, height: 800 } });
  watch(solo);
  await solo.goto(servers.url);
  await solo.click('#btn-host');
  await solo.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent));
  await solo.click('#btn-start');
  await visible(solo, 'play');
  assert.match(await solo.textContent('#toast'), /built-in questions/);
  assert.ok((await solo.textContent('#q-text')).length > 10);
  log('with the API unreachable, a solo game started on built-in questions');

  assert.deepEqual(errors, [], 'no JavaScript errors on any page');
  console.log('\nE2E PASS');
} catch (err) {
  console.error('\nE2E FAIL at step', step + 1, '\n', err);
  if (errors.length) console.error('page errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  await servers.close();
  process.exit(process.exitCode ?? 0);
}
