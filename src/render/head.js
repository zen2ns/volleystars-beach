// Faces, hair and headwear, built from a LOOKS entry.
import * as THREE from '../../vendor/three.module.js';      // the full path, because background threads cannot use the short name
import { V, clamp, ss, mix, g2, profile, tube, grid, sculpt, sheet, band, blob, hoop } from './shapes.js';
import { HEAD, HS, B, has, C, only } from './rig.js';

// ---- the head, modelled around its own centre with half-height 1: a simple shape with a proper jaw.
// Each row is a height: [y, half width, front, back]. Below the ears the back comes forward: that slope is the jawline.
const MAN = [[1, 0, 0, 0], [0.95, 0.27, 0.24, -0.3], [0.82, 0.48, 0.5, -0.58], [0.6, 0.62, 0.67, -0.77], [0.3, 0.69, 0.75, -0.86], [0, 0.69, 0.76, -0.82], [-0.25, 0.665, 0.75, -0.66], [-0.45, 0.63, 0.74, -0.42], [-0.62, 0.56, 0.74, -0.14], [-0.78, 0.43, 0.745, 0.14], [-0.92, 0.29, 0.72, 0.36], [-1, 0.17, 0.62, 0.42], [-1.001, 0, 0.52, 0.52]];
const WOMAN = [[1, 0, 0, 0], [0.95, 0.27, 0.24, -0.3], [0.82, 0.48, 0.5, -0.58], [0.6, 0.62, 0.67, -0.77], [0.3, 0.685, 0.75, -0.86], [0, 0.675, 0.755, -0.82], [-0.25, 0.63, 0.74, -0.64], [-0.45, 0.56, 0.725, -0.38], [-0.62, 0.45, 0.72, -0.08], [-0.78, 0.31, 0.715, 0.2], [-0.9, 0.2, 0.69, 0.4], [-0.97, 0.11, 0.6, 0.44], [-0.971, 0, 0.52, 0.52]];
// a rounder, shorter face: full cheeks and a small soft chin
const ROUND = [[1, 0, 0, 0], [0.95, 0.29, 0.26, -0.32], [0.82, 0.5, 0.52, -0.6], [0.6, 0.65, 0.68, -0.78], [0.3, 0.72, 0.75, -0.86], [0, 0.738, 0.76, -0.82], [-0.2, 0.728, 0.757, -0.7], [-0.4, 0.68, 0.748, -0.47], [-0.57, 0.59, 0.735, -0.2], [-0.71, 0.465, 0.715, 0.06], [-0.82, 0.32, 0.685, 0.27], [-0.89, 0.17, 0.61, 0.4], [-0.891, 0, 0.5, 0.5]];
// One person's face: the basic shape with the cheeks, jaw and chin made wider or narrower and the lower face longer or shorter.
function shaped(l) {
  const T = l.round ? ROUND : l.f ? WOMAN : MAN, { cheek = 1, jaw = 1, chin = 1, long = 1, tuck = 0 } = l.shape || {};
  if (!l.shape) return T;
  const wide = (y) => (y > -0.1 ? mix(cheek, 1, ss(0.1, 0.75, y)) : y > -0.55 ? mix(jaw, cheek, ss(-0.55, -0.1, y)) : mix(chin, jaw, ss(-0.88, -0.55, y)));
  return T.map(([y, w, a, b]) => [y < -0.45 ? -0.45 + (y + 0.45) * long : y, w * wide(y), a - tuck * ss(-0.35, -0.95, y), b]).map((r, i, all) => (i === all.length - 1 && tuck ? [r[0], 0, (all[i - 1][2] + all[i - 1][3]) / 2, (all[i - 1][2] + all[i - 1][3]) / 2] : r));      // tuck: the chin set back
}
let table = MAN;                                         // set by head() for the person being built
function row(y, f) {
  const T = table;
  for (let i = 1; i < T.length; i++) if (y >= T[i][0] || i === T.length - 1) { const a = T[i - 1], b = T[i], t = clamp((a[0] - y) / (a[0] - b[0])); return [Math.max(y, b[0]), mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)]; }
}
const E = 2.35;                                          // how square each slice is
function skull(d, f) {
  const [y, w, front, back] = row(d.y, f), r = Math.hypot(d.x, d.z) || 1e-6, s = d.x / r, c = d.z / r, k = (Math.abs(s) ** E + Math.abs(c) ** E) ** (-1 / E);
  return V(s * k * w, y, (front + back) / 2 + c * k * (front - back) / 2);
}

export function head(k, l) {
  k.kind = 'skin'; table = shaped(l);
  const f = !!l.f, skin = C(l.skin), warm = skin.clone().multiply(C('#f3a588')), put = new THREE.Matrix4().makeScale(HS * (l.face || 1), HS, HS).setPosition(...HEAD), w = only(B.head);
  const hair = C(l.hair.color), browC = l.hair.style === 'bald' ? C('#5e4636') : l.hair.style === 'mohawk' ? C('#2a1d16') : hair.clone().multiplyScalar(0.75), dark = skin.clone().multiplyScalar(0.36), shade = skin.clone().multiply(C('#d39c86'));
  // the point on the front of the face at x, y
  const at = (x, y, lift = 0) => { const [, wd, a, b] = row(y, f); return V(x, y, (a + b) / 2 + (a - b) / 2 * Math.max(0, 1 - Math.min(1, Math.abs(x) / Math.max(wd, 1e-3)) ** E) ** (1 / E) + lift); };
  const add = (g, c, by = w) => k.add(g, c, by, put);
  const low = table[table.length - 1][0], sx = row(-0.03, f)[1] / (f ? 0.672 : 0.687), stub = has(l, 'stubble') ? 0.2 : 0, goat = has(l, 'goatee');
  add(grid(32, 28, (u, v) => { const ph = (u - 0.5) * Math.PI * 2, t = v < 0.12 ? 1 - (v / 0.12) ** 2 * 0.18 : mix(0.82, low, (v - 0.12) / 0.88); const p = skull(V(Math.sin(ph), v === 1 ? low - 0.01 : t, Math.cos(ph)), f); if (l.hair.style !== 'bald' && (p.y > 0.7 || (p.z < -0.1 && p.y > -0.3))) p.multiplyScalar(0.93); return p; }), (p) => {
    const y = (p.y - HEAD[1]) / HS, x = Math.abs(p.x) / HS, z = (p.z - HEAD[2]) / HS;
    if (!['bald', 'mohawk'].includes(l.hair.style) && (y > 0.64 || (z < -0.05 && y > 0.15))) return hair;      // scalp under hair
    if (z < 0) return skin;
    const c = skin.clone().lerp(warm, 0.2 * g2(x - 0.38, y + 0.24, 0.16, 0.12));
    if (stub) c.lerp(hair, stub * ss(-0.3, -0.5, y + 0.15 * ss(0.3, 0.55, x) * -1));
    if (goat) c.lerp(hair, 0.85 * ss(0.17, 0.1, x) * ss(-0.66, -0.74, y));
    return c;
  });

  k.minor = true;
  for (const s of [-1, 1]) {
    // eyes: plain dark ovals under a soft lid line
    const e = at(s * 0.265, 0.03), turn = [0, s * 0.25, 0];
    if (!has(l, 'sunglasses')) {
      k.kind = 'eye';
      add(blob([e.x, e.y, e.z - 0.004], [f ? 0.073 : 0.07, f ? 0.096 : 0.084, 0.03], turn, 14, 11), C(l.eyes).multiplyScalar(0.55));
      add(blob([e.x + 0.021, e.y + 0.031, e.z + 0.0205], [0.015, 0.0155, 0.009], [0, 0, 0], 10, 7), '#ffffff');
      k.kind = 'hair';
      const r = f ? 0.0125 : 0.0085;
      add(tube([at(s * 0.18, f ? 0.085 : 0.075, 0.008), at(s * 0.265, f ? 0.136 : 0.122, 0.014), at(s * 0.352, f ? 0.088 : 0.078, 0.006)].concat(f ? [at(s * 0.385, 0.108, 0.003)] : []), [r, r], { nu: 5, nv: 7 }), dark);
    }
    k.kind = 'hair';
    const lift = l.brow || 0, thick = (f ? 0.02 : l.friend ? 0.033 : 0.028) * (l.brows || 1);
    add(tube([at(s * 0.14, 0.245 + lift, 0.006), at(s * 0.265, 0.282, 0.012), at(s * 0.4, 0.228 - lift, 0.004)], profile([0, thick, 0.016], [0.45, thick, 0.018], [1, thick * 0.4, 0.01]), { nu: 6, nv: 7 }), browC, only(B[s > 0 ? 'browL' : 'browR']));
    k.kind = 'skin';
    const ear = [s * 0.715 * sx, -0.03, -0.06];
    add(blob(ear, [0.045, 0.15, 0.095], [0.1, s * -0.35, s * -0.1], 10, 8), skin); add(blob([ear[0] + s * 0.024, -0.02, -0.03], [0.026, 0.09, 0.05], [0.1, s * -0.35, s * -0.1], 8, 6), shade);
  }
  for (const s of [-1, 1]) {
    k.kind = 'shiny';
    if (has(l, 'earbuds')) { add(blob([s * 0.752 * sx, -0.045, 0.0], [0.034, 0.05, 0.048], [0, 0, 0], 10, 8), '#f6f6f4'); add(tube([V(s * 0.765 * sx, -0.07, 0.02), V(s * 0.76 * sx, -0.2, 0.045)], [0.02, 0.02], { nu: 6, nv: 2 }), '#f6f6f4'); }
    if (has(l, 'studs')) add(blob([s * 0.752 * sx, -0.15, -0.02], 0.022, [0, 0, 0], 8, 6), '#eef1f5');
  }
  k.kind = 'skin';
  // nose: one simple wedge

  const n = l.nose || 1, zz = at(0, -0.1).z;
  add(tube([V(0, 0.09, zz - 0.045), V(0, -0.05, zz + 0.03 * n), V(0, -0.16, zz + 0.09 * n), V(0, -0.205, zz + 0.03 * n)], profile([0, 0.038, 0.03], [0.55, 0.052 * n, 0.055], [0.85, 0.078 * n, 0.058], [1, 0.06 * n, 0.03]), { nu: 9, nv: 8 }), (p) => skin.clone().lerp(warm, 0.22 * ss(HEAD[1], HEAD[1] - 0.17 * HS, p.y)));
  // mouth: modelled closed and level. The corners ride on two small bones and the lower lip on a third,
  // so it can curl up, turn down or open (see `face` in character.js).
  const m = l.mouth || (f ? 0.13 : 0.155), my = -0.445;
  const ride = (lower) => (p) => { const u = clamp(p.x / (m * HS), -1, 1), c = u * u, e = lower * (1 - c); return [u > 0 ? B.mouthL : B.mouthR, c, B.lip, e, B.head, 1 - c - e]; };
  const lineOf = (dy, lift, r = 1) => [-1, -0.5, 0, 0.5, 1].map((u) => at(u * m * r, my + dy, lift));
  // inside of the mouth: folded flat until the lower lip drops
  const inner = (lift, r) => grid(12, 3, (u, v) => { const p = at((u * 2 - 1) * m * r, my, lift); p.y += (0.5 - v) * 1e-4; return p; }, false);
  const fold = (g, from, to, c) => { const n = g.attributes.position; g.applyMatrix4(put); const row = new Map(); for (let j = 0; j < n.count; j++) row.set(n.getX(j).toFixed(6) + n.getY(j).toFixed(7), Math.floor(j / 13) / 3); k.add(g, c, (p) => ride(mix(from, to, row.get(p.x.toFixed(6) + p.y.toFixed(7)) ?? 0))(p)); };
  k.kind = 'hair'; fold(inner(0.006, 0.97), 0, 1, C('#5a2024'));
  k.kind = 'eye'; fold(inner(0.0095, 0.9), 0.04, 0.5, C('#f1ebe0'));
  k.kind = 'hair';
  if (f || l.lips) add(tube(lineOf(-0.016, 0.004, 0.72), (t) => { const r = (f ? 0.026 : 0.024 * l.lips) * Math.sin(Math.PI * mix(0.12, 0.88, t)); return [r, r * 0.5]; }, { nu: 7, nv: 10 }), skin.clone().lerp(C('#b8404c'), f ? 0.42 : 0.26), ride(1));
  add(tube(lineOf(0, 0.0115), [0.0085, 0.0085], { nu: 5, nv: 14 }), dark, ride(0));
  add(tube(lineOf(0, 0.0115), [0.0085, 0.0085], { nu: 5, nv: 14 }), dark, ride(1));

  k.kind = 'skin';
  const x = l.extraColor || '#ffffff';
  if (has(l, 'freckles')) for (const [u, v] of [[0.2, -0.13], [0.27, -0.17], [0.34, -0.12], [0.41, -0.17]]) for (const s of [-1, 1]) add(blob(at(s * u, v, 0.002).toArray(), 0.013, [0, 0, 0], 6, 4), skin.clone().multiply(C('#c98d6c')));
  k.kind = 'hair';
  if (has(l, 'beard')) {
    const top = (a) => a < 1.2 ? mix(mix(-0.62, -0.34, ss(0.2, 0.42, a)), 0.0, ss(0.45, 1.2, a)) : mix(0.0, -0.85, ss(1.3, 2.0, a));
    add(sheet(56, 12, (a) => Math.acos(top(Math.abs(a))), () => Math.PI, (d, v) => skull(d, f).multiplyScalar(mix(0.95, 1.05, Math.sqrt(1 - (1 - Math.min(1, v / 0.2)) ** 2)))), hair);
  }
  if (has(l, 'beard') || has(l, 'moustache') || has(l, 'fuzz')) for (const s of [-1, 1]) add(tube([at(s * -0.015, -0.335, 0.004), at(s * 0.09, -0.332, 0.012), at(s * 0.185, -0.352, 0.002)], (t) => [(has(l, 'fuzz') ? 0.016 : has(l, 'goatee') ? 0.024 : 0.04) * (1 - t * 0.55), 0.016 * (1 - t * 0.5)], { nu: 7, nv: 6 }), hair.clone().lerp(skin, has(l, 'fuzz') ? 0.45 : 0.1));
  k.minor = false; hairdo(add, l, hair, f, k); k.minor = true;
  k.kind = 'shiny';
  if (has(l, 'glasses') || has(l, 'sunglasses')) {
    const sun = has(l, 'sunglasses'), gz = at(0.275, 0.02).z + 0.05;
    for (const s of [-1, 1]) {
      if (sun) add(blob([s * 0.27, 0.02, gz - 0.02], [0.185, 0.13, 0.035], [0.05, s * 0.3, 0]), x); else if (l.frames === 'square') {                 // big rounded squares, dark along the top and clear below
        const g = grid(40, 7, (u, v) => { const t = u * 6.28319, q = v * 6.28319, c = Math.cos(t), n = Math.sin(t), r = (Math.abs(c) ** 3 + Math.abs(n) ** 3) ** (-1 / 3), th = (0.017 + 0.006 * Math.max(0, n)) * (l.thin ? 0.5 : 1); return V(c * r * (0.19 + th * Math.cos(q)), n * r * (0.162 + th * Math.cos(q)), th * Math.sin(q)); });
        g.rotateY(s * 0.26); g.translate(s * 0.285, 0.0, gz);
        add(g, (p) => C(x).lerp(C(l.browline || x), ss(0.05, 0.1, (p.y - HEAD[1]) / HS)));
      } else add(hoop([s * 0.27, 0.02, gz - 0.01], 0.155, 0.017, [1, 0.92, 1], [0, s * 0.28, 0]), x);
      add(tube([V(s * 0.43, 0.05, gz - 0.07), V(s * 0.69 * sx, 0.07, 0.36), V(s * 0.745 * sx, 0.1, 0.08), V(s * 0.72 * sx, 0.125, -0.07)], l.thin ? [0.009, 0.009] : [0.015, 0.015], { nu: 5, nv: 6 }), x);
    }
    add(tube([V(-0.12, 0.05, gz + 0.005), V(0, 0.07, gz + 0.015), V(0.12, 0.05, gz + 0.005)], l.thin ? [0.009, 0.009] : [0.016, 0.016], { nu: 5, nv: 4 }), x);
  }
  k.kind = 'tight';
  if (has(l, 'headband')) add(band((d) => skull(d, f), 0.5, 0.075, 1.05, 0.055), x);
  if (has(l, 'cap') || has(l, 'visor')) {
    const cap = has(l, 'cap');
    if (cap) add(sheet(40, 16, () => 0, () => Math.acos(0.36), (d, v) => { const p = skull(d, f).multiplyScalar(1.1 + 0.02 * v); p.y *= 0.985; return p; }), x);
    if (cap) add(blob([0, 1.09, 0], [0.07, 0.03, 0.07]), C(x).multiplyScalar(0.8));
    else add(band((d) => skull(d, f), 0.47, 0.1, 1.06, 0.055), x);
    add(sculpt(28, 12, (d) => V(d.x * 0.64, 0.41 + d.y * 0.035 - 0.13 * d.x * d.x - 0.1 * clamp(d.z), 0.6 + d.z * (d.z > 0 ? 0.88 : 0.25))), cap ? C(x).multiplyScalar(0.84) : x);
  }
  if (has(l, 'santa')) {                                 // red, flopping to one side, with a fluffy rim and bobble
    k.kind = 'cloth';
    add(tube([V(0, 0.64, -0.06), V(0, 0.9, -0.08), V(0.07, 1.2, -0.12), V(0.4, 1.46, -0.16), V(0.8, 1.3, -0.16), V(1.0, 0.88, -0.12)], profile([0, 0.76, 0.85], [0.25, 0.7, 0.78], [0.5, 0.45, 0.5], [0.75, 0.24, 0.26], [1, 0.09, 0.09]), { nu: 26, nv: 22, out: V(0, 0, 1) }), '#c3202b');
    add(band((d) => skull(d, f), 0.6, 0.13, 1.13, 0.1), '#f4f0e8');
    for (let i = 0; i < 34; i++) { const a = i / 34 * 6.28319, p = skull(V(Math.sin(a) * 0.8, 0.6 + 0.03 * Math.sin(i * 2.4), Math.cos(a) * 0.8), f).multiplyScalar(1.12); add(blob([p.x, p.y - 0.02, p.z], [0.15, 0.15, 0.15], [0, a, 0], 8, 6), i % 2 ? '#f7f4ee' : '#f1ede4'); }
    add(blob([1.02, 0.76, -0.1], [0.18, 0.18, 0.18], [0, 0, 0], 14, 10), '#f7f4ee');
  }
  if (has(l, 'flower')) { for (let i = 0; i < 5; i++) { const q = i * 1.257; add(blob([0.68 + Math.cos(q) * 0.03, 0.36 + Math.sin(q) * 0.11, 0.34 + Math.cos(q) * 0.1], [0.045, 0.075, 0.075], [0, 0.4, 0], 8, 6), x); } add(blob([0.72, 0.36, 0.35], 0.055, [0, 0, 0], 8, 6), '#ffd23f'); }
}

// Loose hair: a close layer with separate locks over it. Curls are short hooks, waves are long swept strands.
const MOP = { short: ['waves', 0.12, 0.04, 0.5, 0.05], spiky: ['waves', 0.2, 0.05, 0.56, 0.1], curly: ['curls', 0.15, 0.09, 0.5, -0.05], afro: ['curls', 0.42, 0.36, 0.56, -0.2] };
function mop(add, l, c, dk, f, k) {
  const set = MOP[l.hair.style], [style, top, side, fringe, length] = set || [l.hair.style, l.hair.top ?? 0.2, l.hair.side ?? 0.1, l.hair.fringe ?? 0.45, l.hair.length ?? 0];
  const curly = style === 'curls', big = l.hair.style === 'afro' || !!l.hair.big, santa = has(l, 'santa'), cap = has(l, 'cap') || santa, straight = !!l.hair.straight, tied = has(l, 'headband') || has(l, 'visor'), lift = l.hair.style === 'spiky';
  // hair cut around the ears: the hairline arches over them, and locks stop above or pass behind
  const mess = l.hair.messy || 0;                         // strands in uneven directions and lengths, lifting at the tips
  const ears = !!l.hair.ears, arch = (a) => (ears ? ss(1.3, 1.42, a) * ss(1.98, 1.86, a) : 0);
  const line = (ph) => { const a = Math.abs(ph); return mix(hang(ph), 0.19, arch(a)); };
  const hang = (ph) => { const a = Math.abs(ph); return a < 1.25 ? mix(straight && !santa ? fringe + (l.hair.part ? 0.16 * ss(0.5, 0.0, Math.abs(ph - 0.12)) : 0.03 * Math.sin(ph * 9)) + 0.06 : l.hair.big ? (l.hair.low ?? 0.6) + 0.1 * ss(0.55, 0, Math.abs(ph - 0.1)) + 0.03 * Math.sin(ph * 11) : 0.58, length, ss(0.62, 1.2, a)) : mix(length, Math.min(length, -0.5), ss(1.4, 2.1, a)); };
  const thick = (d) => { let h = mix(side, top, ss(0.15, 0.8, d.y)); if (cap) h = Math.min(h, 0.05); if (tied) h = mix(h, 0.05, ss(0.3, 0.08, Math.abs(d.y - 0.5)) * ss(-0.3, 0.4, d.z)); return h; };
  add(sheet(ears ? 88 : 44, 16, () => 0, (ph) => Math.acos(line(ph)), (d, v) => skull(d, f).multiplyScalar(mix(0.97, 1.015 + thick(d) * (l.hair.big ? mix(0.72, 0.4, ss(0.2, 0.7, d.z)) : curly ? 0.72 : 0.6), Math.sqrt(1 - clamp((v - 0.86) / 0.14) ** 2)))), dk);
  k.minor = true;
  const fine = !!l.hair.fine;                              // many thin, loosely curving strands
  const N = l.hair.big ? 330 : fine ? 400 : big ? 190 : curly ? 170 : straight ? 190 : 105, rnd = (i) => { const s = Math.sin(i * 127.1) * 43758.5; return s - Math.floor(s); };
  const edge = l.hair.big ? 64 : 0;                       // big curls also tumble along the hairline round the face
  for (let i = 0; i < N + edge; i++) {
    const rim = i >= N, q0 = ((i - N) % 32 + 0.5) / 32 * 2.7 - 1.35, ph = rim ? q0 : i * 2.39996, y = rim ? Math.min(0.9, line(q0) + (i - N < 32 ? 0.035 : 0.16) + 0.05 * rnd(i + 1)) : 1 - (i + 0.5) / N * 1.55, r = Math.sqrt(1 - y * y), d = V(Math.sin(ph) * r, y, Math.cos(ph) * r), a = Math.atan2(Math.sin(ph), Math.cos(ph)), front = Math.abs(a) < 0.9;
    if (!rim && y < (front ? (l.hair.big ? line(a * Math.sign(d.x)) + 0.02 : curly ? fringe - 0.02 : straight ? line(a) + 0.08 : fringe + 0.06) : line(a) + 0.03) || (cap && y > (santa ? 0.56 : 0.3)) || (tied && Math.abs(y - 0.5) < 0.14 && Math.abs(a) < 2)) continue;
    const tint = c.clone().lerp(dk, rnd(i) * 0.7).multiplyScalar(0.92 + rnd(i + 9) * 0.22), h = thick(d);
    const on = (q, k) => { q.normalize(); return skull(q, f).multiplyScalar(1 + thick(q) * k); };
    if (curly) {
      const t = V(rnd(i) - 0.5, rnd(i + 3) - 0.5, rnd(i + 5) - 0.5).cross(d).normalize(), b = d.clone().cross(t), z = (l.hair.big ? 0.19 : big ? 0.15 : 0.13) * (0.8 + rnd(i + 7) * 0.5) * (l.hair.strand || 1), p = on(d.clone(), 0.72), up = Math.max(0.03, h * 0.26);
      add(tube([p.clone().addScaledVector(t, -z).addScaledVector(d, -0.03), p.clone().addScaledVector(t, -z * 0.35).addScaledVector(d, up * 0.8 + 0.03).addScaledVector(b, z * 0.35), p.clone().addScaledVector(t, z * 0.5).addScaledVector(d, up * 0.55 + 0.03).addScaledVector(b, z * 0.2), p.clone().addScaledVector(t, z * 0.75).addScaledVector(d, -0.01).addScaledVector(b, -z * 0.5)], profile([0, 0.03, 0.03], [0.45, 0.062, 0.055], [1, 0.018, 0.018]), { nu: 5, nv: 5, out: d }), tint);
    } else {
      const sweep = y > 0.3 ? V(straight ? (l.hair.part ? Math.sign(d.x - 0.12) * 0.75 : 0.12) + (rnd(i) - 0.5) * (0.35 + mess * 1.1) : 0.55 + (rnd(i) - 0.5) * 0.7, lift ? 0.5 : -0.25, lift ? 0.15 : 0.8) : V((rnd(i) - 0.5) * 0.5, -1, 0), flow = sweep.addScaledVector(d, -sweep.dot(d)).normalize(), z = (y > 0.3 ? 0.3 : 0.26) * (0.8 + rnd(i + 2) * 0.5) * (l.hair.strand || 1);
      const g = (s, k) => { const q = d.clone().addScaledVector(flow, z * s); const low = (Math.abs(Math.atan2(q.x, q.z)) < 0.9 ? fringe - 0.1 : line(Math.atan2(q.x, q.z)) - 0.12 * (1 - arch(Math.abs(Math.atan2(q.x, q.z))))); const least = low - mess * 0.2 * (rnd(i + 11) - 0.35) * (1 - arch(Math.abs(Math.atan2(q.x, q.z)))); if (q.y < least) q.y = least; return on(q, k); };
      const wave = d.clone().cross(flow).multiplyScalar((fine ? 0.05 : straight ? 0.012 : 0.045) * (rnd(i + 4) > 0.5 ? 1 : -1));
      const lock = straight ? [g(-0.8, 0.35), g(-0.1, 0.62 + rnd(i) * 0.12), g(0.6, 0.6 + rnd(i + 1) * (0.12 + mess * 0.35)), g(1.15, 0.42 + mess * 0.75 * rnd(i + 6))].map((p, j) => (fine && j ? p.addScaledVector(wave, j === 2 ? -1 : 0.8).addScaledVector(d, 0.05 * rnd(i + 13)) : p)) : [g(-0.7, 0.5), g(-0.1, 0.95 + rnd(i) * 0.25).add(wave), g(0.7, 0.9 + rnd(i + 1) * 0.3).sub(wave), g(1.35, lift ? 1.2 : 0.55).add(wave)];
      const near = (p) => Math.abs(p.x) > 0.5 && ((p.y + 0.03) / 0.21) ** 2 + ((p.z + 0.05) / 0.17) ** 2 < 1;
      if (ears && lock.some((p, j) => near(p) || (j && (near(p.clone().lerp(lock[j - 1], 0.33)) || near(p.clone().lerp(lock[j - 1], 0.67)))))) continue;
      add(tube(lock, fine ? profile([0, 0.03, 0.02], [0.35, 0.062, 0.03], [0.7, 0.048, 0.024], [1, 0.006, 0.006]) : straight ? profile([0, 0.05, 0.015], [0.35, 0.12, 0.03], [0.7, 0.105, 0.028], [1, 0.03, 0.01]) : profile([0, 0.03, 0.02], [0.35, 0.085, 0.04], [0.7, 0.066, 0.034], [1, 0.008, 0.008]), { nu: 5, nv: 6, out: d }), tint);
    }
  }
}

// Locs: a close layer, then ropes of hair that lie over the head and hang straight down from its widest part.
function locs(add, l, c, dk, f, k) {
  const top = l.hair.top ?? 0.16, low = l.hair.length ?? -0.6, fringe = l.hair.fringe ?? 0.4, rnd = (i) => { const s = Math.sin(i * 91.7) * 43758.5; return s - Math.floor(s); };
  const line = (ph) => { const a = Math.abs(ph); return mix(mix(0.6, 0.1, ss(0.7, 1.35, a)), -0.5, ss(1.4, 2.0, a)); };
  add(sheet(56, 16, () => 0, (ph) => Math.acos(line(ph)), (d, v) => skull(d, f).multiplyScalar(mix(0.97, 1.02 + top * 0.45 * ss(0, 0.8, d.y), Math.sqrt(1 - clamp((v - 0.86) / 0.14) ** 2)))), dk);
  k.minor = true;
  const at = (a, y, out) => { const p = skull(V(Math.sin(a), Math.max(y, -0.05), Math.cos(a)), f); p.x *= out; p.z *= out; p.y = y > 0 ? y * (1 + (out - 1) * 0.9) : y; return p; };
  const N = 88;
  for (let i = 0; i < N; i++) {
    const a = Math.atan2(Math.sin(i * 2.39996), Math.cos(i * 2.39996)), q = Math.abs(a), from = mix(0.97, 0.34, (i / N) ** 0.8);
    const end = mix(fringe + 0.26 * ss(0.1, 0.5, a) * rnd(i + 4) - 0.12 * rnd(i), low + 0.12 - 0.34 * rnd(i + 2) - 0.42 * ss(1.6, 2.3, q), ss(0.85, 1.25, q)), lift = 1.05 + top * mix(1, 0.4, i / N) * (0.75 + 0.5 * rnd(i + 6)), swing = (rnd(i + 5) - 0.5) * 0.55;
    const pts = [0, 0.22, 0.45, 0.7, 1].map((t, j) => at(a + (q < 0.95 ? Math.sign(a) * 0.05 * t + swing * 0.4 * t : swing * t), mix(from, end, t), lift + (j === 0 ? -0.05 : j === 4 ? -0.02 : 0) + 0.085 * (rnd(i * 5 + j) - 0.5) + (j === 3 ? 0.05 : 0)));
    const r = 0.06 + 0.018 * rnd(i + 8);
    add(tube(pts, (t) => { const s = r * (1 + 0.13 * Math.sin(t * 31 + i)) * (t > 0.95 ? 0.8 : 1); return [s, s]; }, { nu: 6, nv: 9, out: V(Math.sin(a), 0.2, Math.cos(a)) }), c.clone().lerp(dk, rnd(i) * 0.8).multiplyScalar(0.9 + 0.35 * rnd(i + 3)));
  }
}

// Very long hair, tucked behind the ears and lying down the back. The top turns with the head; the rest rides on the back.
function flowing(add, l, c, dk) {
  const long = l.hair.length ?? -4, by = (p) => { const u = ss(1.36, 1.52, p.y); return [B.chest, 1 - u, B.head, u]; };
  const off = 0.75 * Math.max(0, l.build - 1);           // a wider back pushes the hair out
  const curve = (keys) => (y) => { for (let i = 1; i < keys.length; i++) if (y >= keys[i][0] || i === keys.length - 1) { const a = keys[i - 1], b = keys[i]; return mix(a[1], b[1], clamp((a[0] - y) / (a[0] - b[0]))); } };
  const half = curve([[0.97, 0.12], [0.8, 0.46], [0.5, 0.68], [0.1, 0.77], [-0.4, 0.8], [-1.2, 0.86], [-2.4, 0.86], [long, 0.7]]), deep = curve([[0.97, 0.2], [0.8, 0.62], [0.5, 0.86], [0.1, 0.95], [-0.5, 0.95], [-1.1, 0.98 + off * 0.35], [-1.9, 1.24 + off], [-3, 1.26 + off], [long, 1.16 + off]]);
  const at = (u, y, lift = 0) => { const a = u * 1.25, k = mix(0.95, 0.12, ss(-0.3, -1.5, y)); return V(half(y) * Math.sin(a) / Math.sin(1.25), y, -(deep(y) + lift) * (1 - k * (1 - Math.cos(a)))); };
  // a solid layer underneath, thick enough to be seen from the front as well
  add(tube([V(0, 0.2, -0.62), V(0, -0.4, -0.76), V(0, -1.1, -0.86), V(0, -1.9, -1.12 - off), V(0, mix(-1.9, long, 0.55), -1.15 - off), V(0, long + 0.3, -1.08 - off)], profile([0, 0.5, 0.2], [0.25, 0.7, 0.18], [0.7, 0.76, 0.12], [1, 0.5, 0.06]), { nu: 20, nv: 20, out: V(0, 0, -1) }), dk, by);
  for (let i = 0; i < 25; i++) {                          // strands from the crown down, with a slow wave, ending at different lengths
    const u = i / 24 * 2 - 1, r = Math.sin(i * 12.9) * 0.5 + 0.5, end = long + 0.5 * u * u + 0.35 * r;
    const ys = [0.95, 0.72, 0.4, 0, -0.5, -1.1, -1.8, mix(-1.8, end, 0.35), mix(-1.8, end, 0.7), end];
    add(tube(ys.map((y, j) => { const p = at(u, y, 0.03 * r); p.x += 0.07 * Math.sin(j * 1.9 + i * 0.8) * ss(-0.5, -2, y); return p; }), profile([0, 0.05, 0.03], [0.2, 0.095, 0.05], [0.75, 0.11, 0.055], [1, 0.02, 0.015]), { nu: 7, nv: 20, out: (p) => V(p.x * 0.8, 0.1 + 0.5 * ss(0.4, 1, p.y), p.z).normalize() }), c.clone().lerp(dk, r * 0.6).multiplyScalar(1 + 0.4 * r), by);
  }
  // combed back from a parting over the forehead and behind the ears
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const t = i / 5; add(tube([V(s * mix(0.03, 0.4, t), mix(0.9, 0.7, t), mix(0.4, 0.48, t)), V(s * mix(0.42, 0.66, t), mix(0.86, 0.5, t), mix(0.2, 0.26, t)), V(s * mix(0.66, 0.77, t), mix(0.5, 0.26, t), mix(-0.12, -0.1, t)), V(s * mix(0.64, 0.7, t), mix(0.05, -0.12, t), mix(-0.5, -0.4, t))], profile([0, 0.03, 0.02], [0.4, 0.1, 0.045], [1, 0.07, 0.04]), { nu: 6, nv: 9, out: V(s, 0.8, 0.2) }), c.clone().lerp(dk, (i % 3) * 0.3)); }
}

// Hair is a few big smooth shapes: a shell over the skull plus whatever hangs, stands or ties up.
function hairdo(add, l, c, f, k) {
  const st = l.hair.style, dk = c.clone().multiplyScalar(0.82);
  if (st === 'bald') return;
  if (st === 'curls' || st === 'waves' || MOP[st]) return mop(add, l, c, dk, f, k);
  if (st === 'locs') return locs(add, l, c, dk, f, k);
  if (st === 'flowing') flowing(add, l, c, dk);
  const front = { buzz: 0.52, bob: 0.5, long: 0.55 }[st] ?? 0.54, side = { bob: -0.62, long: -0.55, ponytail: 0.0, bun: 0.0, flowing: 0.12 }[st] ?? 0.0, back = { buzz: -0.4 }[st] ?? -0.52;
  const thick = { buzz: 0.035, short: 0.09, spiky: 0.12, bob: 0.17, long: 0.13, ponytail: 0.075, bun: 0.075, flowing: 0.09, curly: 0.17, afro: 0.42, mohawk: 0.02 }[st] ?? 0.09;
  const hat = has(l, 'cap') || has(l, 'visor') || has(l, 'headband');
  const line = (ph) => {                               // height of the hairline all the way round
    const a = Math.abs(ph);
    if (st === 'flowing') return mix(mix(0.8, 0.12, ss(0.1, 1.3, a) ** 1.25), back, ss(1.45, 2.1, a));
    const y = a < 1.25 ? mix(front, side, ss(0.6, 1.25, a)) : mix(side, back, ss(1.45, 2.1, a));
    return y - (['bob', 'long', 'short'].includes(st) ? 0.1 * ss(0.5, -0.4, Math.sin(ph)) * ss(0.2, 0.8, Math.cos(ph)) : 0);
  };
  const shell = (d, v) => {
    let t = thick * (0.55 + 0.45 * ss(-0.5, 0.7, d.y));
    if (st === 'short') t += 0.09 * ss(0.2, 0.75, d.y) * ss(-0.2, 0.7, d.z);
    if (st === 'spiky') t += 0.2 * ss(0.35, 0.9, d.y) * ss(-0.5, 0.6, d.z) * (0.75 + 0.25 * Math.sin(d.x * 13));
    if (st === 'curly' || st === 'afro') t += (st === 'afro' ? 0.045 : 0.06) * Math.sin(d.x * 11) * Math.sin(d.y * 11 + 1) * Math.sin(d.z * 11);
    if (st !== 'buzz') t *= 1 + 0.16 * Math.sin(Math.atan2(d.x, d.z) * 17 + d.y * 5) * ss(0.98, 0.7, d.y);      // combed strands
    if (hat) t = st === 'afro' ? mix(t, 0.07, ss(0.32, 0.05, Math.abs(d.y - 0.5)) * ss(-0.15, 0.45, d.z)) : Math.min(t, 0.07);
    return skull(d, f).multiplyScalar(mix(0.96, 1 + t, Math.sqrt(1 - clamp((v - 0.84) / 0.16) ** 2)));
  };
  const fine = st !== 'buzz';
  add(sheet(fine ? 96 : 48, fine ? 22 : 16, () => 0, (ph) => Math.acos(line(ph)), shell), st === 'mohawk' ? C(l.skin).lerp(c, 0.25) : (p) => c.clone().lerp(dk, ss(HEAD[1] + 0.1, HEAD[1] - 0.12, p.y)));
  const out = (p) => V(p.x, p.y * 0.4, p.z).normalize();
  if (st === 'mohawk') add(tube([V(0, 0.7, 0.74), V(0, 1.08, 0.46), V(0, 1.22, -0.05), V(0, 1.0, -0.62), V(0, 0.3, -0.92)], profile([0, 0.07, 0.1], [0.4, 0.1, 0.26], [1, 0.06, 0.08]), { nu: 12, nv: 14, out: (p) => V(0, p.y, p.z).normalize() }), c);
  if (st === 'long') {
    add(tube([V(0, 0.45, -0.68), V(0, -0.35, -0.76), V(0, -1.05, -0.62), V(0, -1.55, -0.56)], profile([0, 0.5, 0.2], [0.55, 0.62, 0.24], [1, 0.4, 0.12]), { nu: 18, nv: 12, out: V(0, 0, -1) }), (p) => c.clone().lerp(dk, ss(HEAD[1], HEAD[1] - 0.2, p.y)));
    for (const s of [-1, 1]) add(tube([V(s * 0.66, 0.35, 0.1), V(s * 0.8, -0.3, 0.0), V(s * 0.66, -1.05, -0.12)], profile([0, 0.2, 0.1], [0.5, 0.26, 0.12], [1, 0.12, 0.07]), { nu: 10, nv: 9, out: V(s, 0, 0) }), c);
  }
  if (st === 'bob') for (const s of [-1, 1]) add(tube([V(s * 0.6, 0.4, 0.22), V(s * 0.8, -0.1, 0.12), V(s * 0.72, -0.66, 0.1)], profile([0, 0.2, 0.09], [0.5, 0.3, 0.12], [1, 0.22, 0.1]), { nu: 12, nv: 9, out: V(s, 0, 0) }), c);
  if (st === 'ponytail') {
    add(hoop([0, 0.5, -0.92], 0.12, 0.05, [1, 1, 1], [-0.5, 0, 0]), l.extraColor || '#ffffff');
    add(tube([V(0, 0.45, -0.82), V(0, 0.52, -1.14), V(0, 0.1, -1.36), V(0, -0.5, -1.26), V(0, -0.98, -1.12)], profile([0, 0.12, 0.12], [0.35, 0.21, 0.19], [0.75, 0.17, 0.15], [1, 0.04, 0.04]), { nu: 12, nv: 14, out: V(0, 0.3, -1) }), (p) => c.clone().lerp(dk, ss(HEAD[1] + 0.05, HEAD[1] - 0.15, p.y)));
  }
  if (l.hair.loose) for (const s of [-1, 1]) add(tube([V(s * 0.44, 0.6, 0.56), V(s * 0.68, 0.3, 0.42), V(s * 0.74, -0.1, 0.3), V(s * 0.69, -0.48, 0.32)], profile([0, 0.06, 0.03], [0.4, 0.085, 0.035], [0.75, 0.06, 0.03], [1, 0.012, 0.01]), { nu: 7, nv: 12, out: V(s, 0, 0.3) }), c);
  if (st === 'bun') add(blob([0, 0.98, -0.42], [0.31, 0.29, 0.31], [0, 0, 0], 16, 12), c);
  if (!hat && (st === 'short' || st === 'bob' || st === 'long')) add(tube([V(-0.42, 0.8, 0.52), V(0.0, 0.84, 0.72), V(0.42, 0.62, 0.68), V(0.68, 0.22, 0.34)], profile([0, 0.1, 0.07], [0.45, 0.22, 0.12], [1, 0.07, 0.05]), { nu: 12, nv: 12, out }), c);
}

