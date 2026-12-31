// All sounds are made on the fly, so there are no files to load.
let ctx, master, noiseBuf, muted = false, sea;
const now = () => ctx.currentTime;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // gentle waves
  sea = ctx.createBufferSource(); sea.buffer = noiseBuf; sea.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 480;
  const g = ctx.createGain(); g.gain.value = 0.05;
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 0.03;
  lfo.connect(lg).connect(g.gain); lfo.start(); sea.connect(f).connect(g).connect(master); sea.start();
}
export function setMuted(m) { muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.7, now(), 0.02); }

function tone(type, f0, f1, dur, vol, at = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = now() + at;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(freq, q, dur, vol, at = 0, type = 'bandpass', attack = 0.004) {
  if (!ctx) return;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = now() + at;
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
export const sfx = {
  bump() { tone('sine', 210, 95, 0.14, 0.5); noise(700, 1, 0.05, 0.18); },
  set() { tone('sine', 340, 210, 0.09, 0.3); noise(1500, 1, 0.03, 0.1); },
  spike(q = 0.5) { tone('triangle', 260, 60, 0.18, 0.75); noise(1300, 0.7, 0.12, 0.55 + q * 0.3); },
  five() { noise(1700, 0.8, 0.07, 0.75); noise(3200, 0.7, 0.05, 0.35, 0.004); tone('triangle', 420, 160, 0.05, 0.2); },
  block() { tone('square', 150, 70, 0.1, 0.22); noise(900, 0.8, 0.1, 0.5); },
  bonk() { tone('sine', 620, 150, 0.16, 0.6); tone('triangle', 310, 90, 0.12, 0.3); noise(800, 1, 0.05, 0.3); },
  net() { noise(2600, 0.6, 0.22, 0.2); },
  sand(p = 1) { noise(420, 0.6, 0.2, 0.35 * p, 0, 'lowpass'); },
  jump() { noise(600, 0.6, 0.09, 0.1); },
  perfect() { tone('sine', 1050, 1050, 0.12, 0.16); tone('sine', 1570, 1570, 0.2, 0.14, 0.07); },
  whistle() { for (let i = 0; i < 2; i++) { tone('square', 2300, 2250, 0.14 + i * 0.1, 0.05, i * 0.17); tone('square', 2370, 2320, 0.14 + i * 0.1, 0.05, i * 0.17); } },
  cheer(v = 1) { noise(1100, 0.5, 1.5, 0.2 * v, 0, 'bandpass', 0.25); noise(2100, 0.7, 1.1, 0.09 * v, 0.05, 'bandpass', 0.2); },
  aww() { tone('triangle', 330, 220, 0.4, 0.09); tone('triangle', 262, 175, 0.45, 0.08, 0.05); },
  click() { tone('sine', 620, 880, 0.07, 0.16); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.35, 0.2, i * 0.13)); },
  lose() { [440, 392, 330].forEach((f, i) => tone('triangle', f, f, 0.4, 0.16, i * 0.2)); },
};
