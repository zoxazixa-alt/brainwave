// End-to-end: network trouble. Signalling drops, wrong codes, lost answers, double taps, sleep.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startServers, newPage, FIXTURE } from './harness.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const CORRECT = new Map(JSON.parse(FIXTURE).map(q => [q.question.text, q.correctAnswer]));
const errors = [];
let step = 0;
const log = msg => console.log(`  ${++step}. ${msg}`);
const visible = (page, id, timeout = 15000) => page.waitForSelector(`#${id}:not([hidden])`, { timeout });
const slow = { countdown: 400, reveal: 60000, board: 60000 };

async function rightTile(page) {
  const answer = CORRECT.get(await page.textContent('#q-text'));
  const labels = await page.$$eval('#tiles .tile span', els => els.map(e => e.textContent));
  return labels.indexOf(answer);
}
async function openRoom(browser, servers, opts = {}) {
  const { page } = await newPage(browser, servers, { viewport: { width: 1280, height: 800 }, timing: slow, ...opts });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(servers.url);
  await page.click('#btn-host');
  await page.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent));
  return { host: page, code: await page.textContent('#room-code') };
}
async function joinAs(browser, servers, code, name, opts = {}, screen = 'wait') {
  const { page } = await newPage(browser, servers, { timing: slow, ...opts });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(servers.url + '#' + code);
  await page.fill('#join-name', name);
  await page.click('#btn-join-go');
  await visible(page, screen);
  return page;
}

const servers = await startServers({ port: 8383, peerPort: 9393 });
const browser = await chromium.launch();
const failures = [];
let scenarioNo = 0;
async function scenario(name, fn) {
  scenarioNo++;
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(String(scenarioNo))) return;
  console.log('Scenario: ' + name);
  try { await fn(); } catch (err) { failures.push(name); console.log('  FAIL: ' + err.message.split('\n')[0]); }
  for (const ctx of browser.contexts()) await ctx.close().catch(() => {});
}
try {
  await scenario('signalling server connection drops on host and phone', async () => {
    const { host, code } = await openRoom(browser, servers);
    const ada = await joinAs(browser, servers, code, 'Ada');
    await host.click('#btn-start');
    await visible(ada, 'play');
    await host.evaluate(() => window.__sockets.at(-1).close());
    await ada.evaluate(() => window.__sockets.at(-1).close());
    await ada.waitForTimeout(4000);
    assert.equal(await ada.isVisible('#closed'), false, 'phone must not think the game ended');
    await ada.click(`.tile[data-i="${await rightTile(ada)}"]`);
    await host.click('#btn-next');
    await visible(ada, 'reveal');
    assert.equal(await ada.textContent('#res-title'), 'Correct!');
    log('after both signalling sockets dropped, the phone kept playing and scored');
    await host.click('#btn-next');
    await visible(host, 'board');
    await joinAs(browser, servers, code, 'Ben', {}, 'board');
    log('host got its room back: a new phone joined mid-game afterwards');
  });

  await scenario('wrong code first, then the right one', async () => {
    const { host, code } = await openRoom(browser, servers);
    const { page: cy } = await newPage(browser, servers, { timing: slow });
    cy.on('pageerror', e => errors.push(e.message));
    await cy.goto(servers.url);
    await cy.click('#btn-join');
    await cy.fill('#join-code', 'ZZZZ');
    await cy.fill('#join-name', 'Cy');
    await cy.click('#btn-join-go');
    await cy.waitForFunction(() => /No game found/.test(document.getElementById('join-error').textContent), null, { timeout: 12000 });
    await cy.fill('#join-code', code);
    await cy.click('#btn-join-go');
    await visible(cy, 'wait');
    await cy.waitForTimeout(20000);
    assert.equal(await cy.isVisible('#closed'), false, 'still in the game 20 s later');
    assert.equal(await cy.isVisible('#toast'), false, 'no reconnect warnings');
    await host.click('#btn-start');
    await visible(cy, 'play');
    await cy.click(`.tile[data-i="${await rightTile(cy)}"]`);
    await host.click('#btn-next');
    await visible(cy, 'reveal');
    assert.equal(await cy.textContent('#res-title'), 'Correct!');
    log('a mistyped code did not break the later, real session (20 s idle, then answered)');
  });

  // The room exists, but this phone can't open a link to it (a router that blocks it, no relay):
  // it must say so, not claim the code is wrong.
  await scenario('a phone that finds the room but cannot connect is told so', async () => {
    const { code } = await openRoom(browser, servers);
    const { page: dee } = await newPage(browser, servers, { timing: slow, net: { joinTimeoutMs: 3000 } });
    dee.on('pageerror', e => errors.push(e.message));
    await dee.addInitScript(() => {
      const RTC = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends RTC { constructor(cfg = {}) { super({ ...cfg, iceServers: [], iceTransportPolicy: 'relay' }); } };
    });
    await dee.goto(servers.url + '#' + code);
    await dee.fill('#join-name', 'Dee');
    await dee.click('#btn-join-go');
    await dee.waitForFunction(() => document.getElementById('join-error').textContent.length > 0, null, { timeout: 12000 });
    const msg = await dee.textContent('#join-error');
    assert.doesNotMatch(msg, /No game found/, msg);
    assert.match(msg, /couldn't connect to the host's screen/i, msg);
    log('a phone that could not open a link to an existing room was told it could not connect: ' + JSON.stringify(msg));
  });

  await scenario('answer tapped while the link is down', async () => {
    const { host, code } = await openRoom(browser, servers);
    const dee = await joinAs(browser, servers, code, 'Dee');
    await host.click('#btn-start');
    await visible(dee, 'play');
    await dee.evaluate(() => window.__dcs.forEach(dc => dc.close()));
    await dee.waitForTimeout(150);
    await dee.click(`.tile[data-i="${await rightTile(dee)}"]`);
    await host.waitForFunction(() => /^1 of 2 answered/.test(document.getElementById('answered').textContent), null, { timeout: 15000 });
    await host.click('#btn-next');
    await visible(dee, 'reveal');
    assert.equal(await dee.textContent('#res-title'), 'Correct!');
    log('the answer reached the host after the phone reconnected');
  });

  await scenario('host double-taps "Reveal now"', async () => {
    const { host, code } = await openRoom(browser, servers);
    const eve = await joinAs(browser, servers, code, 'Eve');
    await host.click('#btn-start');
    await visible(host, 'play');
    await host.dblclick('#btn-next');
    await host.waitForTimeout(1200);
    assert.equal(await host.isVisible('#reveal'), true, 'reveal still on screen');
    assert.equal(await eve.isVisible('#reveal'), true, 'phones saw the reveal');
    log('a double tap revealed the answer instead of skipping past it');
  });

  await scenario('screen wake lock comes back after switching apps', async () => {
    const { host, code } = await openRoom(browser, servers);
    const { page: fay } = await newPage(browser, servers, { timing: slow, wakeLockStub: true });
    fay.on('pageerror', e => errors.push(e.message));
    await fay.goto(servers.url + '#' + code);
    await fay.fill('#join-name', 'Fay');
    await fay.click('#btn-join-go');
    await visible(fay, 'wait');
    await fay.waitForFunction(() => window.__locks.length === 1);
    await fay.evaluate(() => window.__hide());
    await fay.evaluate(() => window.__show());
    await fay.waitForFunction(() => window.__locks.length === 2 && !window.__locks[1].released, null, { timeout: 3000 });
    log('after the page was hidden and shown again, a new wake lock was taken');
  });

  assert.deepEqual(failures, [], 'failed scenarios');
  assert.deepEqual(errors, [], 'no JavaScript errors on any page');
  console.log('\nE2E-NET PASS');
} catch (err) {
  console.error('\nE2E-NET FAIL at step', step + 1, '\n', err.message.split('\n').slice(0, 6).join('\n'));
  if (errors.length) console.error('page errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  await servers.close();
  process.exit(process.exitCode ?? 0);
}
