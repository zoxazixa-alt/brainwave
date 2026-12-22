// End-to-end: seats, removals, tabs, reveal bars and pinned CDN scripts.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startServers, newPage } from './harness.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const errors = [];
let step = 0;
const log = msg => console.log(`  ${++step}. ${msg}`);
const visible = (page, id, timeout = 15000) => page.waitForSelector(`#${id}:not([hidden])`, { timeout });
const slow = { countdown: 400, reveal: 60000, board: 60000 };
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const QRCODE = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';

async function openRoom(browser, servers) {
  const { page } = await newPage(browser, servers, { viewport: { width: 1280, height: 800 }, timing: slow });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(servers.url);
  await page.click('#btn-host');
  await page.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent));
  return { host: page, code: await page.textContent('#room-code') };
}
async function join(page, servers, code, name, screen = 'wait') {
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(servers.url + '#' + code);
  await page.fill('#join-name', name);
  await page.click('#btn-join-go');
  if (screen) await visible(page, screen);
  return page;
}
const lobbyNames = host => host.$$eval('#lobby-players li .nm', els => els.map(e => e.textContent).sort());

const servers = await startServers({ port: 8787, peerPort: 9797 });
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
  await scenario('a phone cannot take the host\'s seat', async () => {
    const { host, code } = await openRoom(browser, servers);
    const { page: mal } = await newPage(browser, servers, { timing: slow });
    await mal.addInitScript(() => localStorage.setItem('bw-key', 'host-self'));
    await join(mal, servers, code, 'Mallory');
    await host.waitForFunction(() => document.querySelectorAll('#lobby-players li').length === 2, null, { timeout: 5000 });
    assert.deepEqual(await lobbyNames(host), ['Host', 'Mallory']);
    log('a phone using the old fixed host id got its own seat; the host kept theirs');
  });

  await scenario('a removed player cannot rejoin', async () => {
    const { host, code } = await openRoom(browser, servers);
    const { page: cy } = await newPage(browser, servers, { timing: slow });
    await join(cy, servers, code, 'Cy');
    await host.click('#lobby-players li:has-text("Cy") .x');
    await cy.waitForFunction(() => /removed you/.test(document.getElementById('home-notice').textContent), null, { timeout: 8000 });
    await join(cy, servers, code, 'Cy', null);
    await cy.waitForFunction(() => /removed you/.test(document.getElementById('join-error').textContent), null, { timeout: 12000 });
    await host.waitForTimeout(500);
    assert.deepEqual(await lobbyNames(host), ['Host']);
    log('after the host removed Cy, Cy\'s rejoin was refused with a clear message');
  });

  await scenario('two tabs in one browser get two seats', async () => {
    const { host, code } = await openRoom(browser, servers);
    const { page: ann, context } = await newPage(browser, servers, { timing: slow });
    const bob = await context.newPage();
    await join(ann, servers, code, 'Ann');
    await join(bob, servers, code, 'Bob');
    await host.waitForFunction(() => document.querySelectorAll('#lobby-players li').length === 3, null, { timeout: 8000 });
    await host.waitForTimeout(12000);
    assert.deepEqual(await lobbyNames(host), ['Ann', 'Bob', 'Host']);
    assert.equal(await host.$$eval('#lobby-players li.off', els => els.length), 0, 'nobody flapping to away');
    for (const p of [ann, bob]) {
      assert.equal(await p.isVisible('#wait'), true);
      assert.equal(await p.isVisible('#toast'), false, 'no reconnect warnings');
    }
    await ann.reload();
    await visible(ann, 'wait');
    await host.waitForTimeout(1500);
    assert.deepEqual(await lobbyNames(host), ['Ann', 'Bob', 'Host'], 'a reload keeps the same seat');
    await ann.close();
    const ann2 = await context.newPage();
    await join(ann2, servers, code, 'Ann');
    await host.waitForTimeout(1500);
    assert.deepEqual(await lobbyNames(host), ['Ann', 'Bob', 'Host'], 'a new tab after closing gets the seat back');
    log('two tabs held separate seats for 12 s; a reload, and a new tab after closing, kept the seat');
  });

  await scenario('the reveal shows bars for how many picked each answer', async () => {
    const { host, code } = await openRoom(browser, servers);
    const { page: p1 } = await newPage(browser, servers, { timing: slow });
    const { page: p2 } = await newPage(browser, servers, { timing: slow });
    await join(p1, servers, code, 'Ann');
    await join(p2, servers, code, 'Bob');
    await host.click('#btn-start');
    await Promise.all([visible(p1, 'play'), visible(p2, 'play'), visible(host, 'play')]);
    await p1.click('.tile[data-i="1"]');
    await p2.click('.tile[data-i="1"]');
    await host.click('.tile[data-i="0"]');
    await visible(p1, 'reveal');
    await p1.waitForTimeout(900);
    const shares = await p1.$$eval('#tiles .tile', ts => ts.map(t => {
      const bar = t.querySelector('.share');
      return bar ? Math.round(100 * bar.getBoundingClientRect().width / t.getBoundingClientRect().width) : null;
    }));
    assert.deepEqual(shares, [33, 67, 0, 0], 'bar widths as % of the tile: ' + JSON.stringify(shares));
    log('reveal bars: 1 of 3 picked A (33%), 2 of 3 picked B (67%)');
  });

  await scenario('tampered CDN scripts are refused', async () => {
    const { page, context } = await newPage(browser, servers, { timing: slow });
    const tamper = route => route.fulfill({
      status: 200, contentType: 'application/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: 'window.__tampered = (window.__tampered || 0) + 1;',
    });
    await context.route(PEERJS, tamper);
    await context.route(QRCODE, tamper);
    await page.goto(servers.url);
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => window.__tampered), undefined, 'altered library code must not run');
    log('altered copies of PeerJS and the QR library were blocked by their integrity hashes');
  });

  assert.deepEqual(failures, [], 'failed scenarios');
  assert.deepEqual(errors, [], 'no JavaScript errors on any page');
  console.log('\nE2E-GUARDS PASS');
} catch (err) {
  console.error('\nE2E-GUARDS FAIL at step', step + 1, '\n', err.message.split('\n').slice(0, 8).join('\n'));
  if (errors.length) console.error('page errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  await servers.close();
  process.exit(process.exitCode ?? 0);
}
