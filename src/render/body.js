// One continuous body. Skin, shirt, trousers and feet are described as solid shapes, melted together, and
// wrapped in a single surface. Clothing is a thicker, differently coloured part of that surface, so there is
// nothing underneath that could poke through when somebody bends.
import * as THREE from '../../vendor/three.module.js';      // the full path, because background threads cannot use the short name
import { V, clamp, ss, mix, profile, tube, blob, grid } from './shapes.js';
import { HIP, KNEE, ANKLE, SH, ELBOW, WRIST, B, has, C, only, shoulderX } from './rig.js';

// The body is modelled with arms and legs slightly spread, so they never melt into each other.
export const SPREAD = { arm: 0.85, leg: 0.13 };
const CELL = 0.0225;
const FONT = { B: ['## ', '# #', '## ', '# #', '## '], I: ['###', ' # ', ' # ', ' # ', '###'], G: ['###', '#  ', '# #', '# #', '###'], S: ['###', '#  ', '###', '  #', '###'], K: ['# #', '# #', '## ', '# #', '# #'], Y: ['# #', '# #', ' # ', ' # ', ' # '], 8: ['###', '# #', '###', '# #', '###'], 1: ['## ', ' # ', ' # ', ' # ', '###'] };
const { sqrt, min, max, abs, sin, cos, hypot } = Math;
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };

// Works in small slices (each `yield` is a chance to draw a frame), so people can be made in the background.
export function* dress(k, l) {
  const f = !!l.f, b = l.build, top = l.top, bot = l.bottom, skin = C(l.skin), warm = skin.clone().multiply(C('#f59a72'));
  const sx = shoulderX(l), px = sx - 0.004, wa = (f ? 0.102 : 0.128) * b, ch = (f ? 0.128 : 0.15) * b, hp = (f ? 0.15 : 0.143) * b;
  const m = f ? 0.86 : 0.97 + (b - 1) * 0.8, n = f ? 0.93 : 0.98 + (b - 1) * 0.7, lx = 0.08 * (0.4 + 0.6 * b), nr = f ? 0.041 : 0.05, seed = l.name.length * 1.7 + b * 9;
  const cA = cos(SPREAD.arm), sA = sin(SPREAD.arm), cL = cos(SPREAD.leg), sL = sin(SPREAD.leg);

  // ---- where a point is on a hanging arm or a straight leg (mirrored to the left side)
  const armAt = (p) => { const x = abs(p.x) - px, y = p.y - SH[1]; return [x * cA + y * sA + px, y * cA - x * sA + SH[1], p.z]; };
  const legAt = (x, y, z) => { const a = x - lx, c = y - HIP; return [a * cL + c * sL + lx, c * cL - a * sL + HIP, z]; };

  // ---- solid shapes. Each returns how far outside it a point is (negative inside).
  const ellipse = (x, z, rx, rz) => (sqrt((x / rx) ** 2 + (z / rz) ** 2) - 1) * min(rx, rz);
  const tr = profile([0, hp, 0.106 * b], [0.27, wa, 0.092 * b], [0.68, ch, 0.113 * b], [0.86, sx * 0.92, 0.088 * b], [1, 0.045, 0.042]);
  const T = (y) => (y - 0.8) / 0.625;
  const trunk = (x, y, z) => { const [rx, rz] = tr(clamp(T(y))); return max(ellipse(x, z, rx, rz), y - 1.43, 0.76 - y); };
  const neck = (x, y, z) => max(hypot(x, z + 0.004) - mix(nr * 1.45, nr, ss(1.38, 1.45, y)), y - 1.55, 1.3 - y);
  const armR = profile([0, 0.05 * m, 0], [0.16, 0.059 * m, 0], [0.4, 0.051 * m, 0], [0.58, 0.041 * m, 0], [0.72, 0.045 * m, 0], [1, 0.028 * m, 0]);
  const armX = (y) => sx + (y > 1.25 ? mix(0.01, -0.06, clamp((y - 1.25) / 0.1)) : mix(0.018, 0.01, clamp((y - 1.07) / 0.18)));
  const along = (q, y0, y1, r) => { const y = clamp(q[1], y0, y1); return hypot(q[0] - armX(y), q[1] - y, q[2]) - r(y); };
  const armD = (q) => along(q, 0.8, 1.345, (y) => armR((1.352 - y) / 0.527)[0]);
  const legR = profile([0, 0.082 * n, 0], [0.25, 0.074 * n, 0], [0.5, 0.052 * n, 0], [0.68, 0.056 * n, 0], [1, 0.037 * n, 0]);
  const legD = (q) => {
    const y = clamp(q[1], 0.07, 0.83), leg = hypot(q[0] - lx, q[1] - y, q[2] + 0.012 * ss(0.45, 0.1, y)) - legR((0.83 - y) / 0.755)[0];
    // foot: heel, arch and a broad front, melted into the ankle and flat underneath
    const z = q[2], w = mix(0.034, 0.05, ss(-0.05, 0.13, z)), h = mix(0.052, 0.026, ss(0.0, 0.15, z)), out = 0.012 * ss(0, 0.16, z);
    const foot = (sqrt(((q[0] - lx - out) / w) ** 2 + ((q[1] - 0.034) / h) ** 2 + ((z - 0.052) / 0.125) ** 2) - 1) * 0.034;
    return max(smin(leg, foot, 0.045), 0.004 - q[1]);
  };

  // ---- what is worn, as [distance, colour, extras] layers. The outermost one at any place is what you see.
  const main = C(top.color), trim = C(top.trim || top.color), tuck = top.kind === 'tank' || !!bot.bib, tank = top.kind === 'tank', jacket = top.kind === 'jacket', open = top.kind === 'open' || jacket;
  const longS = ['long', 'henley', 'hoodie', 'jacket'].includes(top.kind), hood = top.kind === 'hoodie', shade = (c, v) => C(c).multiplyScalar(v);
  const hem = tuck ? 0.918 : 0.772, sleeveEnd = longS ? (top.pushed ? 0.955 : 0.838) : 1.112, neckline = (p) => p.y + p.z * (f ? 0.32 : 0.26);
  const NECK_Y = hood ? 1.436 : 1.408;        // under a hood the cloth runs up to meet it
  const cloth = (ease, cover) => (x, y, z) => {
    const t = T(y), [rx, rz] = tr(clamp(t)), c = tr(0.68), hang = ss(0.68, 0.25, t) * (tuck ? 0 : 0.5), low = tuck ? 0 : ss(0.62, 0.05, t) * cover;
    const X = max(mix(rx, max(rx, c[0] * 0.97), hang) * ease + 0.006, low * 0.196 * mix(1, b, 0.75) * (f ? 0.96 : 1)), Z = max(mix(rz, max(rz, c[1] * 0.98), hang) * ease + 0.008, low * 0.142 * mix(1, b, 0.6));
    const fold = tuck ? 0 : 0.0035 * ss(0.75, 0.2, t) * (sin(Math.atan2(z, x) * 5 + t * 5 + seed) + sin(Math.atan2(z, x) * 8 - t * 7));
    return ellipse(x, z, X, Z) - fold;
  };
  const shirtBody = cloth(hood ? 1.18 : 1.12, 1), slim = cloth(1.05, 0.9);
  const sleeveR = longS ? profile([0, 0.056 * m, 0], [0.2, 0.069 * m, 0], [0.55, 0.057 * m, 0], [0.88, 0.052 * m, 0], [0.945, 0.037 * m, 0], [1, 0.036 * m, 0]) : profile([0, 0.056 * m, 0], [0.45, 0.07 * m, 0], [1, 0.08 * m, 0]);
  const fat = hood ? 1.12 : 1;
  const sleeve = (q) => along(q, sleeveEnd - 0.08, 1.345, (y) => { const t = clamp((1.352 - y) / (1.352 - sleeveEnd)); return sleeveR(t)[0] * fat + (longS ? 0.0022 * sin(t * 40) * ss(0.4, 0.6, t) * ss(0.93, 0.85, t) : 0); }) + (q[1] < sleeveEnd ? (sleeveEnd - q[1]) * 2.6 : 0);
  // Past an edge, cloth drops steeply back to the body instead of ending in a loose lip.
  const past = (...e) => { const m = max(...e); return m > 0 ? m * 2.6 : 0; };
  const shirt = (p, q) => smin(shirtBody(p.x, p.y, p.z) + past(hem - p.y), sleeve(q), 0.045) + past(neckline(p) - NECK_Y);

  const bk = bot.kind, bc = C(bot.color), tights = bk === 'leggings', long = ['jeans', 'sweats', 'linen'].includes(bk);
  const low = { jeans: 0.05, sweats: 0.1, linen: 0.09, leggings: 0.52, jorts: 0.5, sweatshorts: 0.555, chinos: 0.5, cargos: 0.47, trunks: 0.56 }[bk];
  const wide = { jeans: 0.096, sweats: 0.088, linen: 0.097, leggings: 0.08, jorts: 0.1, sweatshorts: 0.106, chinos: 0.097, cargos: 0.103, trunks: 0.102 }[bk] * n;
  const r0 = 0.094 * n * mix(1, b, 0.4);
  const legShape = tights ? profile([0, 0.088 * b, 0], [0.35, 0.09 * n, 0], [1, 0.078 * n, 0]) : bk === 'sweats' ? profile([0, 0.09 * b, 0], [0.2, r0, 0], [0.6, wide, 0], [0.9, wide * 0.86, 0], [0.955, 0.051 * n, 0], [1, 0.05 * n, 0]) : profile([0, 0.09 * b, 0], [0.3, r0, 0], [0.65, long ? wide * 0.93 : wide * 0.98, 0], [1, wide * 1.03, 0]);
  const legT = (y) => clamp((0.87 - y) / (0.87 - low));
  const legOf = (q) => { const y = min(q[1], 0.85), t = legT(y); return hypot(q[0] - lx * mix(1, 1.08, t), q[1] - y, q[2]) - legShape(t)[0] - (long ? 0.0025 * sin(t * 34 + q[0] * 20) * ss(0.6, 0.95, t) * ss(1, 0.94, t) : 0) + past(low - q[1]); };
  const waist = (x, y, z) => { const t = ss(0.84, 0.93, y); return max(ellipse(x, z, hp * mix(1.05, 0.98, t), 0.116 * b * mix(1, 0.94, t)) + past(y - 0.93), 0.765 - y); };

  // ---- layers, innermost first: the shape it adds (d), and the exact edges of the area it covers (each <= 0 inside).
  // The colour of any place is that of the last layer covering it, so an edge is always one clean line.
  const L = [], torso = (...e) => ({ on: (v, arm) => !arm, edges: e }), LIP = 0.008;
  L.push({ kind: 'skin', blend: true, on: () => true, edges: [], color: (p, inArm, ay, ly) => skin.clone().lerp(warm, inArm ? 0.3 * ss(1.0, 0.8, ay) : 0.3 * ss(0.35, 0.03, ly)),
    d: (p, a, g, h) => smin(smin(smin(trunk(p.x, p.y, p.z), armD(a), 0.05), neck(p.x, p.y, p.z), 0.03), min(legD(g), legD(h)), 0.03) });

  const fade = bot.fade ? C(bot.fade) : null, hemH = bk === 'sweats' ? 0.045 : 0.018, belt = bot.belt ? C(bot.belt) : shade(bc, 0.88);
  const blotch = (list) => list && list.map((c, i) => [C(c), ({ p }) => { const x = p.x * 1.15 + i * 3.1, y = p.y + i * 1.7, z = p.z; return sin(x * 27 + 2.1 * sin(y * 17 + z * 9)) + sin(y * 23 + 1.9 * sin(z * 21 + x * 11)) + sin(z * 25 + 2 * sin(x * 13 - y * 15)) - 0.55 - i * 0.12; }]);
  const camo = blotch(bot.camo), camoTop = blotch(top.camo)?.map(([c, g]) => [c, ({ p }) => g({ p: { x: p.x * 1.7, y: p.y * 1.7, z: p.z * 1.7 } })]), onCamo = (p) => { if (camoTop) for (let i = camoTop.length - 1; i >= 0; i--) if (camoTop[i][1]({ p }) > 0) return camoTop[i][0]; return main; };
  const pants = (p, a, g, h) => smin(waist(p.x, p.y, p.z), smin(legOf(g), legOf(h), 0.02), 0.035);
  L.push({ kind: tights ? 'tight' : 'cloth', blend: !!fade, d: pants,
    ...torso((v) => low - LIP - v.ly, (v) => v.p.y - 0.932, (v) => (v.ly > 0.2 ? -1 : hypot(v.lgx - lx * 1.08, v.p.z) - legShape(legT(v.ly))[0] - 0.012)),
    cuts: { y: [0.897], l: [low + hemH], f: camo ? camo.map((c) => c[1]) : [], ...(bot.side ? { z: [-0.02, 0.02] } : {}) },
    plain: (p, ly) => p.y > 0.897 || ly < low + hemH,
    color: (p, inArm, ay, ly) => {
      if (p.y > 0.897) return belt;
      if (ly < low + hemH) return bot.turnup ? C(bot.turnup) : shade(bc, 0.82);
      if (bot.side && abs(p.z) < 0.02 && abs(p.x) > lx) return C(bot.side);
      if (camo) for (let i = camo.length - 1; i >= 0; i--) if (camo[i][1]({ p }) > 0) return camo[i][0];
      return fade ? bc.clone().lerp(fade, ss(-0.01, 0.07, p.z) * ss(0.86, 0.68, ly) * ss(0.24, 0.45, ly) * 0.9) : bc;
    } });
  if (bk === 'cargos') { const e = [(v) => abs(v.p.z) - 0.05, (v) => abs(v.ly - 0.62) - 0.06, (v) => lx + 0.04 - v.lgx]; L.push({ kind: 'cloth', color: () => shade(bc, 0.87), ...torso(...e), d: (p, a, g, h) => { const q = p.x > 0 ? g : h, v = { p, ly: q[1], lgx: q[0] }; return pants(p, a, g, h) - 0.009 + past(...e.map((i) => i(v))); } }); }

  // stripes and bands as lists of heights where the colour changes
  const stripeCuts = [], bandAt = (y) => {
    if (top.band) for (const [y0, y1, c] of top.band) if (y > y0 && y < y1) return C(c);
    if (top.stripe) { const [c, gap, w] = top.stripe; if (y < 1.33 && y > hem + 0.02 && ((y % gap) + gap) % gap < w) return C(c); }
    return null;
  };
  if (top.band) for (const [y0, y1] of top.band) stripeCuts.push(y0, y1);
  if (top.stripe) for (let y = Math.ceil(0.77 / top.stripe[1]) * top.stripe[1]; y < 1.34; y += top.stripe[1]) stripeCuts.push(y, y + top.stripe[2]);
  const cuffY = longS ? sleeveEnd + 0.03 : sleeveEnd + 0.016, sb = top.sleeveBand, sl = top.sleeveLines;
  const shirtEdges = [(v, arm) => (arm ? sleeveEnd - (longS ? -0.003 : LIP) - v.ay : hem - LIP - v.p.y), (v) => neckline(v.p) - NECK_Y - 0.002];
  const shirtLook = {
    kind: 'cloth', on: () => true, edges: shirtEdges,
    cuts: { y: [hem + 0.018, ...stripeCuts], a: [cuffY, ...(sb ? [sleeveEnd + 0.045, sleeveEnd + 0.085] : []), ...(sl ? sl.slice(1).flat().map((y) => sleeveEnd + y) : []), ...(top.stripe ? stripeCuts : [])], n: [NECK_Y - 0.02], ...(camoTop ? { f: camoTop.map((c) => c[1]) } : {}) },
    color: (p, inArm, ay) => {
      if (sl && inArm) for (const [y0, y1] of sl.slice(1)) if (ay > sleeveEnd + y0 && ay < sleeveEnd + y1) return C(sl[0]);
      if (inArm) return ay < cuffY ? shade(main, 0.85) : sb && ay > sleeveEnd + 0.045 && ay < sleeveEnd + 0.085 ? C(sb) : (top.stripe && bandAt(ay)) || onCamo(p);
      if (neckline(p) > NECK_Y - 0.02) return top.trim && !top.collar && !['polo', 'shirt', 'open'].includes(top.kind) ? trim : shade(main, 0.86);
      return p.y < hem + 0.018 ? shade(main, 0.86) : bandAt(p.y) || onCamo(p);
    },
  };
  const wear = (kind, color, shape, edges, more = {}) => L.push({ kind, color, ...torso(...edges), d: (p, a) => shape(p, a) + past(...edges.map((e) => e({ p }))), ...more });
  // a suit jacket: a V down to its button, closed below it
  const suitGap = (y) => (y > 0.97 ? mix(0, 0.086, clamp((y - 0.97) / 0.41)) : -0.004);
  const tieHalf = (y) => mix(0.032, 0.018, clamp((y - 1.03) / 0.28));
  const body = (p) => shirtBody(p.x, p.y, p.z), flatX = (v) => abs(v.p.x);
  if (tank) wear('cloth', () => main, (p) => slim(p.x, p.y, p.z) + 0.002, [(v) => flatX(v) - mix(sx * 0.7, 0.4, ss(1.3, 1.16, v.p.y)), (v) => -(sqrt((v.p.x / (sx * 0.42)) ** 2 + ((v.p.y - 1.43) / (v.p.z > 0 ? 0.135 : 0.1)) ** 2) - 1) * 0.06, (v) => hem - v.p.y]);
  else {
    if (top.under && !open) wear('cloth', () => C(top.under), (p) => body(p) + 0.005, [(v) => hem - 0.034 - v.p.y, (v) => v.p.y - 0.85]);
    if (open) {
      const inner = C(top.under || '#f1ede4'), gap = (v) => (v.p.z > 0 ? top.suit ? suitGap(v.p.y) - flatX(v) : mix(jacket ? 0.098 : 0.078, jacket ? 0.07 : 0.045, ss(1.0, 1.38, v.p.y)) - flatX(v) : -1);
      const under = top.suit ? (p) => body(p) + 0.002 : (p) => slim(p.x, p.y, p.z);      // a suit sits close, so its edges stay clean
      wear('cloth', (p) => (neckline(p) > NECK_Y - 0.03 ? shade(inner, 0.88) : inner), under, [(v) => hem - v.p.y, (v) => neckline(v.p) - NECK_Y + 0.012], { cuts: { n: [NECK_Y - 0.03] } });
      // the tie lies on the shirt, under the jacket
      if (top.tie) {
        const tie = C(top.tie), at = (v, w) => (v.p.z > 0 ? flatX(v) - w : 1);
        wear('cloth', () => tie, (p) => under(p) - 0.004, [(v) => at(v, tieHalf(v.p.y)), (v) => 0.95 - v.p.y, (v) => v.p.y - 1.342]);
        wear('cloth', () => shade(tie, 1.3), (p) => under(p) - 0.009, [(v) => at(v, mix(0.017, 0.025, clamp((v.p.y - 1.338) / 0.045))), (v) => 1.338 - v.p.y, (v) => neckline(v.p) - NECK_Y + 0.004]);
      }
      L.push({ ...shirtLook, edges: [...shirtEdges, (v, arm) => (arm ? -1 : gap(v))], d: (p, a) => shirt(p, a) - 0.005 + past(gap({ p })) });
      // lapels are part of the jacket: the long one below, the collar piece above, and a notch between them
      if (top.suit) {
        const tone = main.clone().lerp(C('#ffffff'), 0.06), from = (y) => max(0, suitGap(y));
        const piece = (w, y0, y1) => wear('cloth', () => tone, (p, a) => shirt(p, a) - 0.009, [(v) => (v.p.z > 0 ? flatX(v) - from(v.p.y) - w(v.p.y) * ss(0, 0.045, v.p.z) : 1), (v) => from(v.p.y) - flatX(v), (v) => y0(v) - v.p.y, (v) => v.p.y - y1(v)]);
        piece((y) => 0.056 * clamp((y - 0.985) / 0.25), () => 0.985, (v) => 1.262 - flatX(v) * 0.12);
        piece(() => 0.042, (v) => 1.268 - flatX(v) * 0.12, () => 1.4);
      }

    } else L.push({ ...shirtLook, d: shirt });
  }
  if (hood) {
    const ring = (p) => { const a = Math.atan2(p.x, -p.z), w = 0.5 + 0.5 * cos(a), rx = 0.092, rz = mix(0.07, 0.1, w), d = hypot(p.x / rx, (p.z + 0.012) / rz) - 1; return hypot(d * 0.085, (p.y - 1.405 + p.z * 0.12) * mix(1.5, 1, w)) - mix(0.022, 0.044, w); };
    L.push({ kind: 'cloth', color: () => shade(main, 0.92), ...torso((v) => ring(v.p) - 0.005), d: ring });
    wear('cloth', () => shade(main, 0.9), (p) => body(p) - 0.006, [(v) => -v.p.z, (v) => flatX(v) - mix(0.1, 0.066, ss(0.9, 0.99, v.p.y)), (v) => 0.862 - v.p.y, (v) => v.p.y - 0.99]);
  }
  if (bot.bib) {
    wear('cloth', () => bc, (p) => body(p) - 0.006, [(v) => flatX(v) - (v.p.z > 0 ? 0.088 : mix(0.09, 0.05, ss(1.0, 1.15, v.p.y))), (v) => v.p.y - (v.p.z > 0 ? 1.2 : 1.15), (v) => 0.88 - v.p.y]);
    wear('cloth', () => bc, (p) => body(p) - 0.006, [(v) => abs(flatX(v) - 0.071) - 0.017, (v) => 1.1 - v.p.y, (v) => v.p.y - 1.45]);
  }

  // ---- everything together
  const field = (p) => { const a = armAt(p), g = legAt(p.x, p.y, p.z), h = legAt(-p.x, p.y, p.z); let v = 1e9; for (const q of L) { const d = q.d(p, a, g, h); if (d < v) v = d; } return v; };
  const tmp = V(0, 0, 0), at3 = (x, y, z) => field(tmp.set(x, y, z));

  // Which bones move a point: by where it is, never by what it is wearing, so everything bends together.
  const weigh = (p) => {
    const a = armAt(p), g = legAt(abs(p.x), p.y, p.z), S = p.x > 0 ? 'L' : 'R';
    const inArm = ss(-0.045, 0.045, trunk(p.x, p.y, p.z) - armD(a)) * ss(0.02, 0.07, abs(p.x)), t = inArm * ss(1.39, 1.25, a[1]), low2 = ss(ELBOW + 0.055, ELBOW - 0.055, a[1]);
    const up = ss(1.42, 1.5, p.y) * (hypot(p.x, p.z) < 0.09 ? 1 : 0), c = ss(0.9, 1.08, p.y), rest = (1 - t) * (1 - t), W = [];
    const put = (id, w) => { if (w > 1e-4) W.push([id, w]); };
    put(B.head, rest * up); put(B.chest, rest * (1 - up) * mix(c, 1, inArm)); put(B['half' + S], 2 * t * (1 - t)); put(B['arm' + S], t * t * (1 - low2)); put(B['fore' + S], t * t * low2);
    const under = rest * (1 - up) * (1 - mix(c, 1, inArm)), hips = ss(0.745, 0.92, p.y), left = ss(-0.03, 0.03, p.x), kn = ss(KNEE + 0.065, KNEE - 0.065, g[1]), ft = ss(0.125, 0.06, g[1]);
    put(B.hips, under * hips);
    for (const [s, w] of [['L', left], ['R', 1 - left]]) { const u = under * (1 - hips) * w; put(B['thigh' + s], u * (1 - kn)); put(B['shin' + s], u * kn * (1 - ft)); put(B['foot' + s], u * kn * ft); }
    W.sort((q, r) => r[1] - q[1]); W.length = min(W.length, 4);
    const sum = W.reduce((q, r) => q + r[1], 0);
    return W.flatMap(([id, w]) => [id, w / sum]);
  };

  // ---- wrap a surface round it (surface nets on a grid, skipping empty space)
  const axis = (a, z) => Array.from({ length: Math.ceil((z - a) / CELL) + 1 }, (_, i) => a + i * CELL), X = axis(-0.69, 0.69), Y = axis(-0.03, 1.57), Z = axis(-0.21, 0.23);
  const nx = X.length, ny = Y.length, nz = Z.length, G = new Float32Array(nx * ny * nz), ix = (i, j, q) => (q * ny + j) * nx + i, BL = 4;
  for (let q = 0; q < nz; q += BL) for (let j = 0; j < ny; j += BL) { yield; for (let i = 0; i < nx; i += BL) {
    const i1 = min(nx, i + BL), j1 = min(ny, j + BL), q1 = min(nz, q + BL), half = CELL * 1.5, mid = at3(X[i] + half, Y[j] + half, Z[q] + half), skip = abs(mid) > CELL * 4.2;
    for (let c = q; c < q1; c++) for (let e = j; e < j1; e++) for (let a = i; a < i1; a++) G[ix(a, e, c)] = skip ? mid : at3(X[a], Y[e], Z[c]);
  } }
  const cell = new Map(), slope = (p, out) => { const h = 0.007, x = p.x, y = p.y, z = p.z; return out.set(at3(x + h, y, z) - at3(x - h, y, z), at3(x, y + h, z) - at3(x, y - h, z), at3(x, y, z + h) - at3(x, y, z - h)).divideScalar(h * 2); }, grad = (p, out) => slope(p, out).normalize();
  const corner = (i, j, q) => {
    const key = ix(i, j, q); let v = cell.get(key); if (v) return v;
    let x = 0, y = 0, z = 0, c = 0;
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, u = e & 1, w = (e >> 1) & 1, o = ax === 0 ? [0, u, w] : ax === 1 ? [u, 0, w] : [u, w, 0], r = [...o]; r[ax] = 1;
      const a = G[ix(i + o[0], j + o[1], q + o[2])], d = G[ix(i + r[0], j + r[1], q + r[2])];
      if (a < 0 !== d < 0) { const t = a / (a - d); x += o[0] + (r[0] - o[0]) * t; y += o[1] + (r[1] - o[1]) * t; z += o[2] + (r[2] - o[2]) * t; c++; }
    }
    const p = V(X[i] + x / c * CELL, Y[j] + y / c * CELL, Z[q] + z / c * CELL), s = V(0, 0, 0);
    for (let k2 = 0; k2 < 2; k2++) { const d = field(p); slope(p, s); p.addScaledVector(s, -clamp(d / max(0.5, s.lengthSq()), -0.008, 0.008) * 0.9); }
    const a = armAt(p), g = legAt(abs(p.x), p.y, p.z);
    v = { p, n: grad(p, V(0, 0, 0)), ay: a[1], sl: trunk(p.x, p.y, p.z) - armD(a), ly: g[1], lgx: g[0] }; cell.set(key, v); return v;
  };
  const between = (a, d, t) => ({ p: a.p.clone().lerp(d.p, t), n: a.n.clone().lerp(d.n, t).normalize(), ay: mix(a.ay, d.ay, t), sl: mix(a.sl, d.sl, t), ly: mix(a.ly, d.ly, t), lgx: mix(a.lgx, d.lgx, t) });
  // cut a list of triangles where s(v) = 0
  const slice = (list, s) => {
    const out = [];
    for (const t of list) {
      const e = t.map((v) => { const q = s(v); return abs(q) < 4e-4 ? 0 : q; });         // no slivers
      if (!(e.some((q) => q > 0) && e.some((q) => q < 0))) { out.push(t); continue; }
      const k1 = e.filter((q) => q > 0).length, lone = e.findIndex((q) => (q > 0) === (k1 === 1)), a = t[lone], c = t[(lone + 1) % 3], d = t[(lone + 2) % 3], ea = e[lone], ec = e[(lone + 1) % 3], ed = e[(lone + 2) % 3];
      const u = between(a, c, ea / (ea - ec)), w = between(a, d, ea / (ea - ed));
      if (ec === 0) out.push([a, c, w], [c, d, w]); else if (ed === 0) out.push([a, u, d], [u, c, d]); else out.push([a, u, w], [u, c, d], [u, d, w]);
    }
    return out;
  };
  const middle = (t) => between(between(t[0], t[1], 0.5), t[2], 1 / 3);
  const paint = (t, id, arm) => {
    const look = L[id], cuts = look.cuts || {};
    let part = [t];
    for (const y of (arm ? cuts.a : cuts.y) || []) part = slice(part, (v) => (arm ? v.ay : v.p.y) - y);
    if (!arm) for (const y of cuts.l || []) part = slice(part, (v) => v.ly - y);
    if (!arm) for (const z of cuts.z || []) part = slice(part, (v) => v.p.z - z);
    for (const s of cuts.f || []) part = slice(part, s);
    if (!arm) for (const y of cuts.n || []) part = slice(part, (v) => neckline(v.p) - y);
    for (const s of part) {
      const o = middle(s), soft = look.blend && !(look.plain && look.plain(o.p, o.ly));
      k.tri(s, soft ? (v) => look.color(v.p, arm, v.ay, v.ly) : look.color(o.p, arm, o.ay, o.ly), look.kind, (v) => (v.w ||= weigh(v.p)));
    }
  };
  const emit = (a, c, d) => {
    for (const t of slice([[a, c, d]], (v) => v.sl)) {
      const arm = middle(t).sl > 0;
      let left = [t];
      for (let id = L.length - 1; id >= 0 && left.length; id--) {
        const { on, edges } = L[id]; if (!on(null, arm)) continue;
        let inside = left; const out = [];
        for (const e of edges) { const keep = []; for (const s of slice(inside, (v) => e(v, arm))) (e(middle(s), arm) <= 0 ? keep : out).push(s); inside = keep; if (!keep.length) break; }
        for (const s of inside) paint(s, id, arm);
        left = out;
      }
    }
  };
  for (let q = 1; q < nz - 1; q++) for (let j = 1; j < ny - 1; j++) { if (j % 12 === 1) yield; for (let i = 1; i < nx - 1; i++) {
    const v = G[ix(i, j, q)] < 0;
    const quad = (a, c, d, e, flip) => { if (a.p.distanceToSquared(d.p) > c.p.distanceToSquared(e.p)) [a, c, d, e] = [c, d, e, a]; if (flip) { emit(a, d, c); emit(a, e, d); } else { emit(a, c, d); emit(a, d, e); } };
    if (v !== G[ix(i + 1, j, q)] < 0) quad(corner(i, j - 1, q - 1), corner(i, j, q - 1), corner(i, j, q), corner(i, j - 1, q), !v);
    if (v !== G[ix(i, j + 1, q)] < 0) quad(corner(i - 1, j, q - 1), corner(i - 1, j, q), corner(i, j, q), corner(i, j, q - 1), !v);
    if (v !== G[ix(i, j, q + 1)] < 0) quad(corner(i - 1, j - 1, q), corner(i, j - 1, q), corner(i, j, q), corner(i - 1, j, q), !v);
  } }

  // ---- small things sewn on: each point is put exactly on the surface and bends with it
  k.minor = true;
  const on = (x, y, back = false, lift = 0.002) => { const s = back ? -1 : 1; let z = 0.24; for (let i = 0; i < 60; i++) { const d = at3(x, y, s * z); if (d < 0.0004) break; z -= max(d * 0.6, 0.0006); } return V(x, y, s * (z + lift)); };
  const flat = (kind, pts, tris, color, back) => {       // a flat shape laid on the cloth
    k.kind = kind; const vs = pts.map(([x, y]) => ({ p: on(x, y, back), n: V(0, 0, back ? -1 : 1) })); for (const v of vs) grad(v.p, v.n);
    for (const t of tris) k.tri(back ? [vs[t[0]], vs[t[2]], vs[t[1]]] : t.map((i) => vs[i]), C(color), kind, (v) => (v.w ||= weigh(v.p)));
  };
  const patch = (x0, y0, x1, y1, color, back = false) => {
    const u = max(1, Math.round((x1 - x0) / 0.016)), w = max(1, Math.round((y1 - y0) / 0.02)), pts = [], tris = [];
    for (let j = 0; j <= w; j++) for (let i = 0; i <= u; i++) pts.push([mix(x0, x1, i / u), mix(y0, y1, j / w)]);
    for (let j = 0; j < w; j++) for (let i = 0; i < u; i++) { const a = j * (u + 1) + i, c = a + u + 1; tris.push([a, a + 1, c], [a + 1, c + 1, c]); }
    flat('cloth', pts, tris, color, back);
  };
  const disc = (x, y, r, color, back = false, turn = 0, petals = 0) => {
    const N = petals ? 20 : 18, pts = [[x, y]], tris = [];
    for (let i = 0; i < N; i++) { const a = i / N * 6.28319, q = petals ? r * (0.6 + 0.4 * abs(cos(a * petals / 2))) : r; pts.push([x + cos(a + turn) * q, y + sin(a + turn) * q]); tris.push([0, i + 1, (i + 1) % N + 1]); }
    flat('cloth', pts, tris, color, back);
  };
  const cord = (pts, r, color, kind = 'cloth') => { k.kind = kind; k.add(tube(pts, [r, r], { nu: 5, nv: pts.length * 2 }), color, weigh); };
  const button = (x, y, color, r = 0.0075) => { const q = on(x, y, false, 0.001), w = weigh(q); k.kind = 'shiny'; k.add(blob([q.x, q.y, q.z], [r, r, 0.0035], [0, 0, 0], 8, 5), color, () => w); };
  if (top.kind === 'henley') { patch(-0.016, 1.25, 0.016, 1.37, shade(main, 1.14)); for (const y of [1.35, 1.31, 1.27]) button(0, y, '#2a251f'); }
  if (top.kind === 'polo') { patch(-0.018, 1.235, 0.018, 1.362, trim); for (const y of [1.34, 1.275]) button(0, y, '#cfc8ba'); }
  if (top.kind === 'shirt') { patch(-0.013, hem + 0.004, 0.013, 1.365, main.clone().lerp(C('#ffffff'), 0.14)); for (let y = 1.34; y > 0.83; y -= 0.095) button(0, y, '#efe9dc'); }
  if (top.pocket) { const x = 0.062 * b; patch(x - 0.03, 1.19, x + 0.03, 1.248, shade(main, 0.9)); patch(x - 0.03, 1.248, x + 0.03, 1.258, shade(main, 0.76)); }
  if (top.print === 'chest') { patch(0.035, 1.262, 0.098, 1.275, '#e9e6de'); patch(0.042, 1.244, 0.092, 1.251, '#b9606a'); }
  if (top.zip) { patch(-0.0035, hem + 0.004, 0.0035, 1.35, top.zip); button(0, 1.335, '#b9bcc2', 0.006); }
  if (top.fur) for (let i = 0; i < 110; i++) {              // fluffy edge of a hood lying on the shoulders
    const a = i * 2.39996, w = 0.5 + 0.5 * cos(a), r = 1.0 + 0.2 * ((i * 37) % 11) / 11, z = -cos(a) * mix(0.074, 0.112, w) * r, p = V(sin(a) * 0.1 * r, 1.424 - z * 0.12 + 0.01 * w + 0.007 * sin(i * 5.1), z - 0.012), q = weigh(p);
    k.kind = 'hair'; k.add(blob([p.x, p.y, p.z], [0.0085, 0.017, 0.0085], [sin(i * 3.7) * 0.9, 0, sin(i * 2.3) * 0.9], 5, 4), C(top.fur).multiplyScalar(0.85 + 0.3 * ((i * 7) % 5) / 5), () => q);
  }
  // block letters, each row of dots joined into strips. words: [[text, middle x, top y, dot size], ...]
  if (top.words) for (const [text, mid, y, s] of top.words) {
    let x = mid - (text.length * 4 - 1) * s / 2;
    for (const ch of text) { (FONT[ch] || []).forEach((r, j) => { for (const m of r.matchAll(/#+/g)) patch(x + m.index * s, y - (j + 1) * s, x + (m.index + m[0].length) * s, y - j * s, top.printColor || '#26262a'); }); x += 4 * s; }
  }
  if (top.lines) for (const [x0, y0, x1, y1] of top.lines) patch(x0, y0, x1, y1, top.printColor || '#26262a');
  // jagged slivers, pointed at both ends: [x, y, x, y, width]
  if (top.shards) for (const back of top.under ? [false] : [false, true]) for (const [x0, y0, x1, y1, w] of top.shards) {
    const n = max(3, Math.round(hypot(x1 - x0, y1 - y0) / 0.018)), pts = [], tris = [];
    for (let i = 0; i <= n; i++) { const t = i / n, r = w * 0.5 * min(1, t / 0.3, (1 - t) / 0.55), x = mix(x0, x1, t) + (i % 2 ? 0.0015 : -0.0015), y = mix(y0, y1, t); pts.push([x - r, y], [x + r, y]); }
    for (let i = 0; i < n; i++) { const a = i * 2; tris.push([a, a + 2, a + 1], [a + 1, a + 2, a + 3]); }
    flat('cloth', pts, tris, top.printColor || '#e9e6de', back);
  }
  if (top.dots) for (let i = 0; i < 9; i++) for (const s of i % 2 ? [-0.5, 0.5] : [0]) { const y = 1.315 - i * 0.031, x = s * tieHalf(y); if (abs(x) + 0.006 < suitGap(y)) disc(x, y, 0.0028, top.dots); }
  if (top.suit) button(0.008, 0.945, '#0c0c0e', 0.009);
  if (jacket && top.collar && !top.suit) for (let y = 1.26; y > 0.85; y -= 0.1) button(mix(0.098, 0.07, ss(1.0, 1.38, y)) + 0.012, y, top.buttons || '#efe9dc');
  if (top.print === 'logo') for (const [y, words] of [[1.272, [[0.04, 0.066], [0.07, 0.098]]], [1.256, [[0.044, 0.094]]], [1.24, [[0.04, 0.058], [0.062, 0.098]]]]) for (const [x0, x1] of words) patch(x0, y - 0.0105, x1, y, top.printColor || '#26262a');
  if (top.print === 'sun') disc(0, 1.2, 0.05, top.printColor || '#e8a13c');
  if (top.print === 'flowers') { let i = 0; for (const [x, y] of [[-0.09, 1.27], [0.085, 1.2], [-0.055, 1.13], [0.1, 1.05], [-0.1, 0.99], [0.05, 0.94], [-0.045, 0.86], [0.1, 0.84]]) for (const back of [false, true]) disc(back ? -x : x, y, 0.031, [trim.clone().lerp(C('#ffffff'), 0.25), '#f3e9d2', top.printColor || '#e9a63a'][i++ % 3], back, i * 1.3, 5); }
  if (hood && !top.zip) for (const s of [-1, 1]) cord([on(s * 0.032, 1.36, false, 0.004), on(s * 0.035, 1.3, false, 0.004), on(s * 0.03, 1.225, false, 0.004)], 0.004, top.cord || '#efe9dc');
  if (bot.bib) { for (const s of [-1, 1]) button(s * 0.071, 1.178, '#d9b45a', 0.011); patch(-0.048, 1.07, 0.048, 1.14, shade(bc, 0.86)); patch(-0.048, 1.14, 0.048, 1.149, shade(bc, 0.7)); }
  if (['sweats', 'sweatshorts', 'trunks', 'linen'].includes(bk)) for (const s of [-1, 1]) cord(tuck ? [on(s * 0.008, 0.9), on(s * 0.017, 0.865, false, 0.003), on(s * 0.02, 0.815, false, 0.003)] : [on(s * 0.014, hem - 0.004, false, 0.0), on(s * 0.018, hem - 0.03, false, 0.004), on(s * 0.021, hem - 0.06, false, 0.004)], 0.0042, bot.cord || '#f0ece2');
  if (bot.belt && tuck) patch(-0.018, 0.9, 0.018, 0.926, '#b9b6ad');
  if (has(l, 'necklace') || has(l, 'star')) {
    const metal = has(l, 'star') ? '#dfe3e8' : '#e0b04a', low3 = tank ? 1.3 : 1.292, side = nr * 0.98, q = on(0, low3, false, 0.004), w = weigh(q);
    const arc = [-1, -0.8, -0.55, -0.28, 0, 0.28, 0.55, 0.8, 1].map((t) => { const y = mix(low3, 1.414, abs(t) ** 1.3), x = side * sin(t * 1.45) * mix(1.35, 1.2, abs(t)); return on(x, y, false, 0.0035); });
    // the rest of the chain: round the sides and back of the neck, resting on whatever is there
    const end = arc[arc.length - 1], a0 = Math.atan2(end.x, end.z), turns = [0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
    const round = (s, u) => { const a = mix(a0, Math.PI, u), y = mix(1.414, 1.443, u * (2 - u)); let r = 0.2; for (let i = 0; i < 60; i++) { const d = at3(s * sin(a) * r, y, cos(a) * r); if (d < 0.0004) break; r -= max(d * 0.6, 0.0005); } return V(s * sin(a) * (r + 0.0035), y, cos(a) * (r + 0.0035)); };
    cord([...turns.map((u) => round(-1, u)).reverse(), ...arc, ...turns.map((u) => round(1, u))], 0.0032, metal, 'shiny');
    if (has(l, 'star')) for (const turn of [0, Math.PI]) {
      const c = [0, 1, 2, 0].map((i) => V(sin(turn + i * 2.0944) * 0.017, low3 - 0.02 + cos(turn + i * 2.0944) * 0.017, q.z + 0.004));
      for (let i = 0; i < 3; i++) { k.kind = 'shiny'; k.add(tube([c[i], c[i].clone().lerp(c[i + 1], 0.5), c[i + 1]], [0.0026, 0.0026], { nu: 5, nv: 2 }), metal, () => w); }
    } else { k.kind = 'shiny'; k.add(blob([0, low3 - 0.01, q.z + 0.002], [0.011, 0.014, 0.004]), metal, () => w); }
  }

  // Collars: one folded piece of cloth with real thickness. It stands up against the neck, turns over at the top
  // and comes down to rest just off the shirt, ending in two points.
  if (['polo', 'shirt', 'open'].includes(top.kind) || top.collar) {
    const a1 = top.suit ? 0.17 : jacket ? 0.74 : open ? 0.66 : 0.17, N = 56, cache = new Map();         // a1: where the front ends are, as an angle from the middle
    const out = (a, y) => { const key = `${a.toFixed(4)} ${y.toFixed(4)}`; let r = cache.get(key); if (r === undefined) { r = 0.24; for (let i = 0; i < 90; i++) { const d = at3(sin(a) * r, y, cos(a) * r); if (d < 0.0004) break; r -= max(d * 0.6, 0.0004); } cache.set(key, r); } return r; };
    const place = (a, y, lift) => { const r = max(out(a, y), out(a - 0.07, y) - 0.001, out(a + 0.07, y) - 0.001) + lift + (jacket ? 0.002 : 0); return V(sin(a) * r, y, cos(a) * r); };
    const section = (t) => {                                          // t: -1 one front end, 0 the back of the neck, 1 the other end
      const q = abs(t), s = t < 0 ? -1 : 1, a = s * (Math.PI - q * (Math.PI - a1)), f2 = ss(0.25, 1, q), tip = clamp((q - 0.74) / 0.26) ** 1.25;
      const y = mix(1.456, open ? 1.392 : 1.404, f2), drop = mix(0.046, 0.05, f2) + tip * (open ? 0.036 : 0.034) - (top.suit ? 0.016 : 0), ae = a + s * tip * (top.suit ? 0.16 : open || jacket ? 0.1 : 0.3);
      const leaf = (v, lift) => place(mix(a, ae, v), y - drop * v, lift + 0.004 * v * (1 - v) * 4);
      const edge = leaf(1, 0.0085), under = leaf(1, 0.0025);
      // where the leaf leaves the neck it hangs free, straight from the fold to the shoulder, instead of hugging the neck
      const fold = place(a, y, 0.0125), hang = (v, thick) => { const p = leaf(v, 0.0085 - thick), l2 = fold.clone().lerp(edge, v); l2.y += 0; const rp = hypot(p.x, p.z), rl = hypot(l2.x, l2.z) + 0.004 * sin(v * Math.PI) - thick; return rl > rp ? p.multiplyScalar(1).setX(p.x * rl / rp).setZ(p.z * rl / rp) : p; };
      return [place(a, y - 0.03, 0.0015), place(a, y - 0.012, 0.003), place(a, y, 0.0045), place(a, y + 0.0045, 0.008), fold, hang(0.25, 0), hang(0.5, 0), hang(0.75, 0), hang(0.93, 0), edge.clone().add(V(0, -0.0015, 0)), under, hang(0.75, 0.006), hang(0.4, 0.006), place(a, y - 0.004, 0.0075)];
    };
    const rows = Array.from({ length: N + 1 }, (_, i) => section(i / N * 2 - 1)), M = rows[0].length;
    const mid = (r) => (j) => r[j].clone().lerp(r[j < 5 ? j : M + 4 - j] || r[j], 0.5);         // closes the two ends
    k.minor = false; k.kind = 'cloth';
    k.add(grid(N + 2, M, (u, v) => { const i = Math.round(u * (N + 2)), j = Math.round(v * M) % M; return i === 0 ? mid(rows[0])(j) : i === N + 2 ? mid(rows[N])(j) : rows[i - 1][j].clone(); }, false), trim, weigh);
    k.minor = true;
  }
  // big headphones hanging round the neck: the band behind it, the cups resting on the collarbones
  if (has(l, 'headphones')) {
    const c = C(l.headphones || '#f4f4f2'), pad = C('#c9cbce'), chest = only(B.chest), ring = [];
    const rest = (a, y, lift) => { let r = 0.24; for (let i = 0; i < 80; i++) { const d = at3(sin(a) * r, y, cos(a) * r); if (d < 0.0004) break; r -= max(d * 0.6, 0.0005); } return V(sin(a) * (r + lift), y, cos(a) * (r + lift)); };
    for (const s of [-1, 1]) {
      const p = on(s * 0.07, 1.332), n2 = grad(p, V(0, 0, 0)), put = (off) => new THREE.Matrix4().compose(p.clone().addScaledVector(n2, off), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n2), V(1, 1, 1));
      k.kind = 'tight'; k.add(blob([0, 0, 0], [0.047, 0.053, 0.018], [0, 0, 0], 18, 8), pad, chest, put(0.012));
      k.kind = 'shiny'; k.add(blob([0, 0, 0], [0.044, 0.05, 0.023], [0, 0, 0], 18, 10), c, chest, put(0.026));
      k.add(blob([0, 0, 0], [0.026, 0.03, 0.007], [0, 0, 0], 14, 6), c.clone().multiplyScalar(0.86), chest, put(0.0465));
      const side = [p.clone().addScaledVector(n2, 0.026).add(V(s * 0.012, 0.036, -0.004))];
      for (const [a, y] of [[0.95, 1.4], [1.35, 1.418], [1.8, 1.43], [2.3, 1.438], [2.75, 1.442]]) side.push(rest(s * a, y, 0.014));
      if (s < 0) ring.push(...side); else ring.push(rest(Math.PI, 1.443, 0.014), ...side.reverse());
    }
    k.kind = 'shiny'; k.add(tube(ring, [0.0085, 0.0085], { nu: 9, nv: 48 }), c, chest);
  }

  // ---- hands and toes: solid pieces that start well inside the wrist and the foot and move with them
  k.minor = false;
  for (const [S, s] of [['L', 1], ['R', -1]]) {
    const hx = s * (sx + 0.018), fore = only(B['fore' + S]), foot = only(B['foot' + S]), h = f ? 1.0 : 1.14, hc = skin.clone().lerp(warm, 0.3);
    const armM = new THREE.Matrix4().makeTranslation(s * px, SH[1], 0).multiply(new THREE.Matrix4().makeRotationZ(s * SPREAD.arm)).multiply(new THREE.Matrix4().makeTranslation(-s * px, -SH[1], 0));
    const legM = new THREE.Matrix4().makeTranslation(s * lx, HIP, 0).multiply(new THREE.Matrix4().makeRotationZ(s * SPREAD.leg)).multiply(new THREE.Matrix4().makeTranslation(-s * lx, -HIP, 0));
    const hand = (kind, g, c) => { k.kind = kind; k.add(g, c, fore, armM); };
    hand('skin', tube([V(hx, WRIST + 0.045, 0.003), V(hx, 0.785, 0.01), V(hx, 0.73, 0.013)], profile([0, 0.022 * m, 0.021 * m], [0.35, 0.028 * h, 0.022 * h], [0.7, 0.038 * h, 0.02 * h], [1, 0.037 * h, 0.017 * h]), { nu: 11, nv: 7, out: V(1, 0, 0) }), hc);
    [0.028, 0.0095, -0.009, -0.027].forEach((z, i) => hand('skin', tube([V(hx, 0.755, 0.013 + z * h * 0.9), V(hx - s * 0.003, 0.705, 0.014 + z * 1.05 * h), V(hx - s * 0.011, [0.672, 0.664, 0.669, 0.681][i], 0.015 + z * h)], [0.0102 * h, 0.0102 * h], { nu: 6, nv: 3 }), hc));
    hand('skin', tube([V(hx, 0.8, 0.018), V(hx - s * 0.006, 0.762, 0.05), V(hx - s * 0.01, 0.73, 0.062)], [0.0135 * h, 0.0135 * h], { nu: 6, nv: 3 }), hc);
    if (has(l, 'watch') && s > 0) { hand('tight', tube([V(hx, 0.88, 0), V(hx, 0.868, 0), V(hx, 0.856, 0)], [0.041 * m, 0.041 * m], { nu: 14, nv: 2, cap: 0.05 }), l.watchColor || '#2a2622'); hand('shiny', blob([hx + s * 0.041 * m, 0.868, 0], [0.007, 0.018, 0.018], [0, 0, 0], 10, 6), '#c9ccd0'); }
    if (has(l, 'bracelet') && s < 0) hand('tight', tube([V(hx, 0.866, 0), V(hx, 0.861, 0), V(hx, 0.856, 0)], [0.039 * m, 0.039 * m], { nu: 12, nv: 2, cap: 0.05 }), l.braceletColor || l.extraColor || '#c9703c');
    for (let i = 0; i < 5; i++) { const x = s * (lx + 0.013 + (i - 2) * 0.0172), z = 0.17 - i * 0.0085 - (i === 0 ? 0.002 : 0); k.kind = 'skin'; k.add(tube([V(x * 1, 0.026, 0.115 - i * 0.004), V(x, 0.021, 0.15 - i * 0.006), V(x, 0.016, z)], [i ? 0.0098 : 0.0128, i ? 0.0105 : 0.0125], { nu: 7, nv: 3, out: V(0, 1, 0) }), skin.clone().lerp(warm, 0.32), foot, legM); }
    if (has(l, 'anklet') && s < 0) { k.kind = 'tight'; k.add(tube([V(s * lx, 0.142, -0.01), V(s * lx, 0.137, -0.01), V(s * lx, 0.132, -0.01)], [0.045 * n, 0.047 * n], { nu: 12, nv: 2, cap: 0.05 }), l.extraColor || '#c9703c', only(B['shin' + S]), legM); }
  }
}
