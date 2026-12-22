// Phone-to-phone links over PeerJS (WebRTC data channels).
// The host registers a fixed id built from the room code; phones connect to it.
// The signalling server is only needed to (re)connect: live games run peer to peer,
// so losing it must never end a game. Messages are small JSON objects.

const PREFIX = 'brainwave-v1-';
const NET = {
  joinTimeoutMs: 15000,  // one connection attempt: "no such room" takes ~5-6 s to come back, a relay adds a few
  openTimeoutMs: 12000,  // how long registering with the signalling server may take
  pingMs: 2500,          // heartbeat interval, both directions
  silentMs: 8000,        // no message for this long means the link is dead
  retryWindowMs: 45000,  // how long a phone keeps trying to get back in
  ...(globalThis.BW_CONFIG?.net || {}),
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

export function peerId(code) {
  return PREFIX + String(code).trim().toLowerCase();
}

function peerOptions() {
  return { debug: 0, ...(globalThis.BW_CONFIG?.peer || {}) };
}

// Register with the signalling server. The error listener only lives until 'open':
// later errors (a dropped socket, an unknown peer) must not tear the peer down.
function openPeer(id) {
  return new Promise((resolve, reject) => {
    const PeerCtor = globalThis.Peer;
    if (!PeerCtor) { reject(Object.assign(new Error('offline'), { type: 'no-library' })); return; }
    const peer = id ? new PeerCtor(id, peerOptions()) : new PeerCtor(peerOptions());
    const done = () => { clearTimeout(timer); peer.off('open', onOpen); peer.off('error', onError); };
    const onOpen = () => { done(); resolve(peer); };
    const onError = err => { done(); peer.destroy(); reject(err); };
    const timer = setTimeout(() => onError(Object.assign(new Error('offline'), { type: 'timeout' })), NET.openTimeoutMs);
    peer.on('open', onOpen);
    peer.on('error', onError);
  });
}

// Get a peer whose signalling socket dropped back onto the server, keeping its id.
function reopen(peer) {
  return new Promise((resolve, reject) => {
    if (peer.destroyed) { reject(new Error('destroyed')); return; }
    if (peer.open && !peer.disconnected) { resolve(); return; }
    const done = () => { clearTimeout(timer); peer.off('open', onOpen); peer.off('error', onError); };
    const onOpen = () => { done(); resolve(); };
    const onError = err => { if (err?.type === 'peer-unavailable') return; done(); reject(err); };
    const timer = setTimeout(() => { done(); reject(new Error('offline')); }, NET.openTimeoutMs);
    peer.on('open', onOpen);
    peer.on('error', onError);
    try { if (peer.disconnected) peer.reconnect(); } catch (err) { done(); reject(err); }
  });
}

function safeSend(conn, msg) {
  try { if (conn && conn.open) { conn.send(msg); return true; } } catch { /* channel closing */ }
  return false;
}

export async function hostRoom({ makeCode, onHello, onJoined, onAnswer, onLeave, onBack, onSignal, onError }) {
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
  let closed = false;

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
        onAnswer?.(key, msg.choice, msg.qi);
      }
    });
    const gone = () => {
      if (key && conns.get(key) === conn) { conns.delete(key); heard.delete(key); quiet.delete(key); onLeave?.(key); }
    };
    conn.on('close', gone);
    conn.on('error', gone);
  });

  // Losing the signalling server doesn't touch live players, but new joins and
  // reconnects need it back, so keep retrying with a growing pause.
  let reviving = false;
  peer.on('disconnected', async () => {
    if (reviving || closed) return;
    reviving = true;
    onSignal?.(false);
    for (let wait = 1000; !closed && !peer.destroyed; wait = Math.min(wait * 2, 15000)) {
      await sleep(wait);
      try { await reopen(peer); onSignal?.(true); break; } catch { /* try again */ }
    }
    reviving = false;
  });
  peer.on('error', err => onError?.(err));

  const pulse = setInterval(() => {
    const now = Date.now();
    for (const [key, conn] of conns) {
      safeSend(conn, { t: 'ping' });
      if (!quiet.has(key) && now - (heard.get(key) || now) > NET.silentMs) { quiet.add(key); onLeave?.(key); }
    }
  }, NET.pingMs);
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
      closed = true;
      clearInterval(pulse);
      globalThis.removeEventListener?.('pagehide', bye);
      bye();
      setTimeout(() => peer.destroy(), 150);
    },
  };
}

export async function joinRoom({ code, key, name, onState, onClosed, onKicked, onReconnecting, onReconnected }) {
  let peer = await openPeer(null);
  let conn = null;
  let ended = false;
  let kicked = false;
  let heardAt = Date.now();
  let pulse = 0;
  // The last answer sent. A send can look fine while the channel is already dying, so
  // it goes again after every reconnect; the host ignores repeats and stale questions.
  let lastAnswer = null;

  function connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const c = peer.destroyed ? null : peer.connect(peerId(code), { reliable: true, serialization: 'json' });
      if (!c) { reject(new Error('offline')); return; }
      const finish = (err, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer.off('error', onPeerError);
        if (err) { try { c.close(); } catch { /* already closed */ } reject(err); } else resolve(value);
      };
      // The signalling server answers "peer-unavailable" at once when no room has this code. A room
      // that exists but never opens a link (a router blocking it, no relay) is a different failure.
      const timer = setTimeout(() => finish(new Error('no-link')), NET.joinTimeoutMs);
      const onPeerError = err => { if (err?.type === 'peer-unavailable') finish(new Error('not-found')); };
      peer.on('error', onPeerError);
      c.on('open', () => safeSend(c, { t: 'hello', key, name }));
      c.on('data', msg => {
        if (!msg || typeof msg !== 'object') return;
        if (c === conn || msg.t === 'welcome') heardAt = Date.now();
        if (msg.t === 'welcome') { conn = c; finish(null, msg); }
        else if (msg.t === 'reject') finish(new Error(msg.reason || 'rejected'));
        else if (c !== conn) return;
        else if (msg.t === 'state') onState(msg.s);
        else if (msg.t === 'bye') { end(); onClosed?.('bye'); }
        else if (msg.t === 'kicked') { kicked = true; onKicked?.(); }
      });
      c.on('close', () => { if (settled && c === conn) dropped(); else finish(new Error('no-link')); });
    });
  }

  async function ensurePeer() {
    if (peer.destroyed) peer = await openPeer(null);
    else if (peer.disconnected || !peer.open) await reopen(peer);
  }

  let reconnecting = false;
  async function dropped() {
    if (ended || reconnecting) return;
    if (kicked) { end(); return; }
    reconnecting = true;
    conn = null;
    onReconnecting?.();
    const giveUpAt = Date.now() + NET.retryWindowMs;
    for (let wait = 500; !ended && Date.now() < giveUpAt; wait = Math.min(wait * 1.6, 5000)) {
      await sleep(wait);
      if (ended || kicked) break;
      try {
        await ensurePeer();
        await connect();
        heardAt = Date.now();
        reconnecting = false;
        if (lastAnswer) safeSend(conn, lastAnswer);
        onReconnected?.();
        return;
      } catch (err) {
        if (['full', 'closed', 'removed'].includes(err?.message)) break;
      }
    }
    reconnecting = false;
    if (!ended) { end(); onClosed?.('lost'); }
  }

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
    end();
    throw err;
  }

  // Heartbeat starts only once we're in, and stops with end().
  pulse = setInterval(() => {
    if (ended || reconnecting) return;
    safeSend(conn, { t: 'ping' });
    if (Date.now() - heardAt > NET.silentMs) {
      const stale = conn;
      conn = null; // ignore anything late from the silent link
      try { stale?.close(); } catch { /* ignore */ }
      dropped();
    }
  }, NET.pingMs);

  return {
    name: welcome.name,
    color: welcome.color,
    answer(choice, qi) {
      lastAnswer = { t: 'answer', choice, qi };
      return safeSend(conn, lastAnswer);
    },
    leave() { end(); },
  };
}
