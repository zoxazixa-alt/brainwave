// Phone-to-phone links over PeerJS (WebRTC data channels).
// The host registers a fixed id built from the room code; phones connect to it.
// Messages are small JSON objects; the host sends absolute state, never deltas.

const PREFIX = 'brainwave-v1-';
const JOIN_TIMEOUT_MS = 8000;
const OPEN_TIMEOUT_MS = 12000;
const PING_MS = 2500;   // both sides send a heartbeat this often
const SILENT_MS = 8000; // no message for this long means the other side is gone

export function peerId(code) {
  return PREFIX + String(code).trim().toLowerCase();
}

function peerOptions() {
  return { debug: 0, ...(globalThis.BW_CONFIG?.peer || {}) };
}

function openPeer(id) {
  return new Promise((resolve, reject) => {
    const PeerCtor = globalThis.Peer;
    if (!PeerCtor) { reject(Object.assign(new Error('offline'), { type: 'no-library' })); return; }
    const peer = id ? new PeerCtor(id, peerOptions()) : new PeerCtor(peerOptions());
    const timer = setTimeout(() => { peer.destroy(); reject(Object.assign(new Error('offline'), { type: 'timeout' })); }, OPEN_TIMEOUT_MS);
    peer.once('open', () => { clearTimeout(timer); resolve(peer); });
    peer.once('error', err => { clearTimeout(timer); peer.destroy(); reject(err); });
  });
}

function safeSend(conn, msg) {
  try { if (conn && conn.open) conn.send(msg); } catch { /* channel closing */ }
}

export async function hostRoom({ makeCode, onHello, onJoined, onAnswer, onLeave, onBack, onError }) {
  let peer = null;
  let code = '';
  for (let attempt = 0; attempt < 5 && !peer; attempt++) {
    code = makeCode();
    try {
      peer = await openPeer(peerId(code));
    } catch (err) {
      if (err?.type !== 'unavailable-id' || attempt === 4) throw err;
    }
  }

  const conns = new Map(); // player key -> DataConnection
  const heard = new Map(); // player key -> last time we heard from them
  const quiet = new Set(); // keys reported as gone because they went silent

  peer.on('connection', conn => {
    let key = null;
    conn.on('data', msg => {
      if (!msg || typeof msg !== 'object') return;
      if (key && conns.get(key) === conn) {
        heard.set(key, Date.now());
        if (quiet.delete(key)) onBack?.(key);
      }
      if (msg.t === 'hello' && typeof msg.key === 'string' && msg.key) {
        const reply = onHello({ key: msg.key.slice(0, 64), name: String(msg.name ?? '').slice(0, 40) });
        if (reply?.t === 'welcome') {
          key = msg.key.slice(0, 64);
          const old = conns.get(key);
          conns.set(key, conn);
          if (old && old !== conn) old.close();
          heard.set(key, Date.now());
          quiet.delete(key);
          safeSend(conn, reply);
          onJoined?.(key);
        } else {
          safeSend(conn, reply || { t: 'reject', reason: 'closed' });
          setTimeout(() => conn.close(), 300);
        }
      } else if (msg.t === 'answer' && key) {
        onAnswer?.(key, msg.choice);
      }
    });
    const gone = () => {
      if (key && conns.get(key) === conn) { conns.delete(key); heard.delete(key); quiet.delete(key); onLeave?.(key); }
    };
    conn.on('close', gone);
    conn.on('error', gone);
  });

  // Losing the signalling server doesn't drop live players, but new joins need it back.
  peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
  peer.on('error', err => onError?.(err));

  const pulse = setInterval(() => {
    const now = Date.now();
    for (const [key, conn] of conns) {
      safeSend(conn, { t: 'ping' });
      if (!quiet.has(key) && now - (heard.get(key) || now) > SILENT_MS) { quiet.add(key); onLeave?.(key); }
    }
  }, PING_MS);
  // Tell phones right away when the host page closes, instead of letting them time out.
  const bye = () => { for (const conn of conns.values()) safeSend(conn, { t: 'bye' }); };
  globalThis.addEventListener?.('pagehide', bye);

  return {
    code,
    send(key, msg) { safeSend(conns.get(key), msg); },
    broadcast(makeMsg) { for (const [key, conn] of conns) safeSend(conn, makeMsg(key)); },
    kick(key) {
      const conn = conns.get(key);
      conns.delete(key);
      safeSend(conn, { t: 'kicked' });
      setTimeout(() => conn?.close(), 300);
    },
    close() {
      clearInterval(pulse);
      globalThis.removeEventListener?.('pagehide', bye);
      bye();
      setTimeout(() => peer.destroy(), 150);
    },
  };
}

export async function joinRoom({ code, key, name, onState, onClosed, onKicked, onReconnecting }) {
  const peer = await openPeer(null);
  let conn = null;
  let ended = false;
  let kicked = false;
  let retries = 0;
  let heardAt = Date.now();

  function connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const c = peer.connect(peerId(code), { reliable: true, serialization: 'json' });
      const finish = (err, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer.off('error', onPeerError);
        if (err) { try { c.close(); } catch { /* already closed */ } reject(err); } else resolve(value);
      };
      const timer = setTimeout(() => finish(new Error('not-found')), JOIN_TIMEOUT_MS);
      const onPeerError = err => { if (err?.type === 'peer-unavailable') finish(new Error('not-found')); };
      peer.on('error', onPeerError);
      c.on('open', () => safeSend(c, { t: 'hello', key, name }));
      c.on('data', msg => {
        if (!msg || typeof msg !== 'object') return;
        if (c === conn || msg.t === 'welcome') heardAt = Date.now();
        if (msg.t === 'bye' && c === conn) { end(); onClosed?.(); return; }
        if (msg.t === 'welcome') { conn = c; finish(null, msg); }
        else if (msg.t === 'reject') finish(new Error(msg.reason || 'rejected'));
        else if (msg.t === 'state' && c === conn) onState(msg.s);
        else if (msg.t === 'kicked') { kicked = true; onKicked?.(); }
      });
      c.on('close', () => { if (settled && c === conn) dropped(); else finish(new Error('not-found')); });
    });
  }

  let reconnecting = false;
  async function dropped() {
    if (ended || reconnecting) return;
    reconnecting = true;
    try { await retry(); } finally { reconnecting = false; }
  }

  async function retry() {
    if (ended) return;
    if (kicked) { end(); return; }
    if (retries < 3) {
      retries++;
      onReconnecting?.();
      await new Promise(r => setTimeout(r, 800 * retries));
      try {
        if (peer.disconnected && !peer.destroyed) peer.reconnect();
        await connect();
        retries = 0;
        heardAt = Date.now();
        return;
      } catch { /* fall through to try again */ }
      return retry();
    }
    end();
    onClosed?.();
  }

  const pulse = setInterval(() => {
    if (ended) return;
    safeSend(conn, { t: 'ping' });
    if (!reconnecting && Date.now() - heardAt > SILENT_MS) {
      const stale = conn;
      conn = null; // ignore anything late from the silent link
      try { stale?.close(); } catch { /* ignore */ }
      dropped();
    }
  }, PING_MS);

  function end() {
    if (ended) return;
    ended = true;
    clearInterval(pulse);
    try { conn?.close(); } catch { /* ignore */ }
    peer.destroy();
  }

  let welcome;
  try {
    welcome = await connect();
  } catch (err) {
    peer.destroy();
    throw err;
  }

  return {
    name: welcome.name,
    color: welcome.color,
    answer(choice) { safeSend(conn, { t: 'answer', choice }); },
    leave() { end(); },
  };
}
