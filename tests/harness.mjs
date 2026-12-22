// Test harness: static file server + local PeerJS server + browser pages wired to them.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
export const FIXTURE = readFileSync(new URL('./fixtures/api-easy.json', import.meta.url), 'utf8');
export const QUIZZ_FIXTURE = readFileSync(new URL('./fixtures/quizz-facile.json', import.meta.url), 'utf8');

export async function startServers({ port = 8181, peerPort = 9191 } = {}) {
  const server = http.createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('not found');
    }
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  const { PeerServer } = require('peer');
  const peerServer = PeerServer({ port: peerPort, host: '127.0.0.1', path: '/' });
  await new Promise(r => setTimeout(r, 300));
  return {
    url: `http://127.0.0.1:${port}/`,
    peerPort,
    async close() { server.close(); peerServer.close?.(); peerServer._server?.close?.(); },
  };
}

export async function newPage(browser, servers, { viewport = { width: 390, height: 844 }, api = 'fixture', quizz = 'fixture', locale = 'en-US', timing = { countdown: 600, reveal: 900, board: 900 }, net, useLocalPeer = true, wakeLockStub = false } = {}) {
  const context = await browser.newContext({ viewport, locale, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  const peer = useLocalPeer ? { host: '127.0.0.1', port: servers.peerPort, path: '/', secure: false } : undefined;
  await context.addInitScript(cfg => { window.BW_CONFIG = cfg; }, { peer, timing, net });
  // Instruments for tests: every signalling socket and data channel the page opens.
  await context.addInitScript(() => {
    const WS = window.WebSocket;
    window.__sockets = [];
    window.WebSocket = class extends WS { constructor(...a) { super(...a); window.__sockets.push(this); } };
    window.__dcs = [];
    const make = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (...a) { const dc = make.apply(this, a); window.__dcs.push(dc); return dc; };
  });
  if (wakeLockStub) {
    await context.addInitScript(() => {
      window.__vis = 'visible';
      Object.defineProperty(document, 'visibilityState', { get: () => window.__vis, configurable: true });
      window.__locks = [];
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
        request: async () => { const s = new EventTarget(); s.released = false; s.release = async () => { s.released = true; s.dispatchEvent(new Event('release')); }; window.__locks.push(s); return s; },
      } });
      window.__hide = () => { window.__vis = 'hidden'; for (const l of window.__locks) if (!l.released) l.release(); document.dispatchEvent(new Event('visibilitychange')); };
      window.__show = () => { window.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); };
    });
  }
  if (api === 'fixture') {
    await context.route('https://the-trivia-api.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: FIXTURE }));
  } else if (api === 'down') {
    await context.route('https://the-trivia-api.com/**', route => route.abort('failed'));
  }
  // QuizzAPI (French questions): the fixture is served for every difficulty.
  if (quizz === 'fixture') {
    await context.route('https://quizzapi.jomoreschi.fr/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: QUIZZ_FIXTURE }));
  } else if (quizz === 'down') {
    await context.route('https://quizzapi.jomoreschi.fr/**', route => route.abort('failed'));
  }
  // Settings live on the browser profile, so every tab opened in it gets them.
  const page = await context.newPage();
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  return { context, page };
}
