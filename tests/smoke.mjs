// Smoke test against the real services: PeerJS cloud signalling, The Trivia API and QuizzAPI.
// SMOKE_LANG=fr plays a French room with French screens.
import { createRequire } from 'node:module';
import { startServers, newPage } from './harness.mjs';
import { openRoom, join, playGame } from './bot.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servers = await startServers({ port: 8282, peerPort: 9292 });
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
const browser = await chromium.launch({ proxy });
const fr = process.env.SMOKE_LANG === 'fr';
const errors = [];
try {
  const real = { api: 'real', quizz: 'real', locale: fr ? 'fr-FR' : 'en-US', useLocalPeer: false };
  const { page: host } = await newPage(browser, servers, { ...real, viewport: { width: 1280, height: 800 } });
  const { page: phone } = await newPage(browser, servers, real);
  for (const p of [host, phone]) p.on('pageerror', e => errors.push(e.message));
  const code = await openRoom(host, servers.url, { qlang: fr ? 'fr' : 'en', length: '10' });
  await join(phone, servers.url, code, 'Ada');
  const asked = await playGame(host, [phone]);
  console.log(`room ${code}: ${asked.length} questions, e.g. "${asked[0]?.text}"`);
  if (asked.length !== 10 || errors.length) throw new Error(`expected 10 questions and no page errors; got ${asked.length}, ${errors.join('; ')}`);
  console.log('SMOKE PASS');
} catch (e) {
  console.log('SMOKE FAIL', e);
  process.exitCode = 1;
} finally {
  await browser.close();
  await servers.close();
  process.exit(process.exitCode ?? 0);
}
