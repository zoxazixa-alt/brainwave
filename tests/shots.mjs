// Screenshots of every screen at phone and laptop sizes, for a visual check.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
import { startServers, newPage } from './harness.mjs';

const OUT = process.argv[2] || 'shots';
// BW_SHOTS_LANG=fr: every page in French. BW_SHOTS_QUIZZ=down: French built-in questions (they have facts).
const lang = { locale: process.env.BW_SHOTS_LANG === 'fr' ? 'fr-FR' : 'en-US', quizz: process.env.BW_SHOTS_QUIZZ || 'fixture' };
mkdirSync(OUT, { recursive: true });
const servers = await startServers();
const browser = await chromium.launch();
try {
  const { page: hostP } = await newPage(browser, servers, { ...lang, viewport: { width: 1280, height: 800 }, timing: { countdown: 600, reveal: 60000, board: 60000 } });
  const { page: phone } = await newPage(browser, servers, lang);
  const { page: phone2 } = await newPage(browser, servers, lang);
  await hostP.goto(servers.url);
  await hostP.screenshot({ path: `${OUT}/01-home-desktop.png` });
  await phone.goto(servers.url);
  await phone.screenshot({ path: `${OUT}/02-home-phone.png`, fullPage: true });
  await hostP.click('#btn-host');
  await hostP.fill('#host-name', 'Maya');
  await hostP.locator('#host-name').dispatchEvent('change');
  await hostP.waitForFunction(() => /^[A-Z]{4}$/.test(document.getElementById('room-code').textContent));
  const code = await hostP.textContent('#room-code');
  await phone.goto(servers.url + '#' + code);
  await phone.screenshot({ path: `${OUT}/03-join-phone.png` });
  await phone.fill('#join-name', 'Ada');
  await phone.click('#btn-join-go');
  await phone.waitForSelector('#wait:not([hidden])');
  await phone2.goto(servers.url + '#' + code);
  await phone2.fill('#join-name', 'Ben');
  await phone2.click('#btn-join-go');
  await hostP.waitForFunction(() => document.querySelectorAll('#lobby-players .player').length === 3);
  await hostP.screenshot({ path: `${OUT}/04-lobby-desktop.png` });
  await phone.screenshot({ path: `${OUT}/05-wait-phone.png` });
  await hostP.click('#btn-start');
  await phone.waitForSelector('#starting:not([hidden])');
  await phone.screenshot({ path: `${OUT}/06-starting-phone.png` });
  await hostP.waitForSelector('#play:not([hidden])');
  await phone.waitForSelector('#play:not([hidden])');
  await hostP.waitForTimeout(1500);
  await hostP.screenshot({ path: `${OUT}/07-question-desktop.png` });
  await phone.screenshot({ path: `${OUT}/08-question-phone.png` });
  await phone.click('.tile[data-i="0"]');
  await phone.screenshot({ path: `${OUT}/09-locked-phone.png` });
  await phone2.click('.tile[data-i="1"]');
  await hostP.click('.tile[data-i="2"]');
  await hostP.waitForSelector('#reveal:not([hidden])');
  await phone.waitForSelector('#reveal:not([hidden])');
  await hostP.waitForTimeout(500);
  await hostP.screenshot({ path: `${OUT}/10-reveal-desktop.png` });
  await phone.screenshot({ path: `${OUT}/11-reveal-phone.png`, fullPage: true });
  await hostP.click('#btn-next');
  await phone.waitForSelector('#board:not([hidden])');
  await phone.waitForTimeout(1200);
  await hostP.screenshot({ path: `${OUT}/12-board-desktop.png` });
  await phone.screenshot({ path: `${OUT}/13-board-phone.png` });
  for (let i = 0; i < 9; i++) {
    await hostP.click('#btn-board-next');
    await hostP.waitForSelector('#play:not([hidden])');
    await phone.click('.tile[data-i="' + (i % 4) + '"]');
    await hostP.click('#btn-next');
    await hostP.waitForSelector('#reveal:not([hidden])');
    await hostP.click('#btn-next');
    await hostP.waitForFunction(() => !document.getElementById('board').hidden || !document.getElementById('final').hidden);
  }
  await phone.waitForSelector('#final:not([hidden])');
  await hostP.waitForTimeout(1600);
  await hostP.screenshot({ path: `${OUT}/14-final-desktop.png` });
  await phone.screenshot({ path: `${OUT}/15-final-phone.png`, fullPage: true });
  console.log('shots done');
} finally {
  await browser.close();
  await servers.close();
}

process.exit(0);
