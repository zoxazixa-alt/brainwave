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

export async function newPage(browser, servers, { viewport = { width: 390, height: 844 }, api = 'fixture', timing = { countdown: 600, reveal: 900, board: 900 }, useLocalPeer = true } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  const page = await context.newPage();
  const peer = useLocalPeer ? { host: '127.0.0.1', port: servers.peerPort, path: '/', secure: false } : undefined;
  await page.addInitScript(cfg => { window.BW_CONFIG = cfg; }, { peer, timing });
  if (api === 'fixture') {
    await page.route('https://the-trivia-api.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: FIXTURE }));
  } else if (api === 'down') {
    await page.route('https://the-trivia-api.com/**', route => route.abort('failed'));
  }
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  return { context, page };
}
