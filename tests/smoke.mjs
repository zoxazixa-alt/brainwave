// Smoke test against the real services: PeerJS cloud signalling and The Trivia API.
// SMOKE_LANG=fr plays a French room (French screens) against the real QuizzAPI.
import { createRequire } from 'node:module';
import { startServers, newPage } from './harness.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servers = await startServers({ port: 8282, peerPort: 9292 });
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
const browser = await chromium.launch({ proxy });
const t0 = Date.now();
const at = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
const fr = process.env.SMOKE_LANG === 'fr';
try {
  const real = { api: 'real', quizz: 'real', locale: fr ? 'fr-FR' : 'en-US', useLocalPeer: false, timing: { countdown: 3000, reveal: 60000, board: 60000 } };
  const { page: host } = await newPage(browser, servers, { ...real, viewport: { width: 1280, height: 800 } });
  const { page: phone } = await newPage(browser, servers, real);
  await host.goto(servers.url);
  await host.click('#btn-host');
  await host.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent), null, { timeout: 30000 });
  const code = await host.textContent('#room-code');
  console.log(at(), 'room opened on the PeerJS cloud:', code);
  await phone.goto(servers.url + '#' + code);
  await phone.fill('#join-name', 'Smoke');
  await phone.click('#btn-join-go');
  await phone.waitForSelector('#wait:not([hidden])', { timeout: 30000 });
  console.log(at(), 'phone joined over WebRTC');
  await host.click('#btn-start');
  await phone.waitForSelector('#play:not([hidden])', { timeout: 30000 });
  const toast = await host.isVisible('#toast') ? await host.textContent('#toast') : '';
  console.log(at(), 'question on phone:', JSON.stringify(await phone.textContent('#q-text')), toast ? `(toast: ${toast})` : fr ? '(from QuizzAPI)' : '(from the live API)');
  await phone.click('.tile[data-i="0"]');
  await host.click('.tile[data-i="1"]');
  await phone.waitForSelector('#reveal:not([hidden])', { timeout: 15000 });
  console.log(at(), 'reveal on phone:', await phone.textContent('#res-title'), await phone.textContent('#res-points'));
  console.log('SMOKE PASS');
} catch (err) {
  console.log(at(), 'SMOKE FAIL:', err.message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  await browser.close();
  await servers.close();
  process.exit(process.exitCode ?? 0);
}
