// Small synthesised sound effects (no audio files). Muted state is remembered.
const KEY = 'bw-muted';
let ctx = null;
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }

export function isMuted() { return muted; }
export function setMuted(value) {
  muted = !!value;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* ignore */ }
}

export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return;
  try { ctx = new AC(); } catch { ctx = null; }
}

function tone(freq, start, dur, { type = 'sine', gain = 0.16, slide = 0 } = {}) {
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

const SOUNDS = {
  tap: () => tone(660, 0, 0.08, { type: 'triangle', gain: 0.12 }),
  tick: () => tone(1100, 0, 0.05, { type: 'square', gain: 0.04 }),
  join: () => { tone(523, 0, 0.1, { type: 'triangle' }); tone(784, 0.08, 0.14, { type: 'triangle' }); },
  count: () => tone(440, 0, 0.16, { type: 'triangle', gain: 0.14 }),
  go: () => { tone(523, 0, 0.12, { type: 'triangle' }); tone(659, 0.1, 0.12, { type: 'triangle' }); tone(784, 0.2, 0.24, { type: 'triangle' }); },
  correct: () => { tone(660, 0, 0.12, { type: 'triangle' }); tone(990, 0.1, 0.22, { type: 'triangle' }); },
  wrong: () => tone(220, 0, 0.32, { type: 'sawtooth', gain: 0.07, slide: 0.6 }),
  reveal: () => tone(392, 0, 0.18, { type: 'sine', gain: 0.12 }),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.2, { type: 'triangle', gain: 0.13 })),
};

export function play(name) {
  if (muted || !ctx || ctx.state !== 'running') return;
  try { SOUNDS[name]?.(); } catch { /* audio glitches are harmless */ }
}
