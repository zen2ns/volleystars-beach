// Things on and around the beach. Each function adds one object to a Parts collection, so they all end up in a few meshes.
import * as THREE from 'three';
import { V, clamp, grid, mix, ss, tube } from './shapes.js';
import { Parts } from './matte.js';
import { matte } from './surface.js';
import { tileNoise } from './textures.js';

const C = (c) => new THREE.Color(c), n1 = tileNoise(8, 77), TAU = Math.PI * 2;
const PLANK = ['#c9b390', '#bda582', '#d3bf9d', '#b59c78'], WOOD = '#9a7d5c', WHITE = '#f4efe4';

// A box with softened edges.
export function rbox(w, h, d, r = 0.03) {
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, half = [w / 2, h / 2, d / 2], q = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)], inn = v.map((a, k) => Math.sign(a) * (half[k] - r)), out = v.map((a, k) => (Math.abs(a) > half[k] * 0.9 ? Math.sign(a) : 0));
    q.set(...out).normalize(); n.setXYZ(i, q.x, q.y, q.z);
    p.setXYZ(i, inn[0] + q.x * r, inn[1] + q.y * r, inn[2] + q.z * r);
  }
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rod = (r, l, n = 8, r2 = r) => new THREE.CylinderGeometry(r2, r, l, n);

// Builds in an object's own space: place(parts, [x, y, z], turn)(geometry, colour, position, rotation, scale)
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
export function place(parts, o, turn = 0, size = 1) {
  const back = new THREE.Matrix4().compose(V(...o), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), V(size, size, size)).invert(), l = V(0, 0, 0);
  return (geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], bend = null) => {
    if (!geo.index) { geo.setIndex([...Array(geo.attributes.position.count).keys()]); geo.computeVertexNormals(); }
    geo.applyMatrix4(M.compose(V(...pos), Q.setFromEuler(E.set(...rot)), typeof scale === 'number' ? V(scale, scale, scale) : V(...scale)));
    parts.add(geo, typeof color === 'function' ? (q, n) => color(l.copy(q).applyMatrix4(back), n) : color, o, size, [0, turn, 0], bend);
    geo.dispose();
  };
}
// A straight beam between two points.
const beam = (put, a, b, w, color, round = false) => {
  const A = V(...a), B = V(...b), l = A.distanceTo(B), g = round ? rod(w, l, 7) : box(w, l, w), m = A.clone().add(B).multiplyScalar(0.5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), B.sub(A).normalize())); put(g, color, [m.x, m.y, m.z]);
};

// ---------------------------------------------------------------- rocks

// A boulder: a ball with flat faces cut off it.
export function rock(put, r, seed, pos = [0, 0, 0]) {
  const g = new THREE.SphereGeometry(1, 22, 15), a = g.attributes.position, v = V(0, 0, 0), cuts = [];
  for (let i = 0; i < 15; i++) { const y = 1 - (2 * (i + 0.5)) / 15, k = i * 2.39996 + seed * 1.7, s = Math.sqrt(1 - y * y); cuts.push([V(Math.cos(k) * s, y, Math.sin(k) * s), 0.62 + 0.3 * n1(i * 0.173 + seed * 0.37, seed * 0.11)]); }
  for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); for (const [n, d] of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.93); } a.setXYZ(i, v.x * 1.25, v.y * 0.86, v.z); }
  g.computeVertexNormals();
  const top = C('#b9aa99'), side = C('#8d8074'), low = C('#5b5450');
  put(g, (q, n) => low.clone().lerp(side, ss(-0.35 * r, 0.25 * r, q.y - pos[1])).lerp(top, ss(0.25, 0.9, n.y)), pos, [0, seed, 0.12 * Math.sin(seed)], r);
}

// ---------------------------------------------------------------- shade and towels

export function umbrella(solid, cloth, o, c1, c2, lean, turn = 0) {
  const put = place(solid, o, turn), H = 2.62, top = V(-Math.sin(lean) * H, Math.cos(lean) * H, 0), rot = [0, 0, lean], spot = (r, a, y) => V(Math.cos(a) * r, y, Math.sin(a) * r).applyEuler(E.set(...rot)).add(top);
  put(rod(0.03, 1.5, 10), WHITE, [-Math.sin(lean) * 0.6, Math.cos(lean) * 0.6, 0], rot); put(rod(0.022, 1.45, 10), '#c9ccd0', [-Math.sin(lean) * 1.95, Math.cos(lean) * 1.95, 0], rot);
  put(rod(0.045, 0.1, 10), '#3d4a55', [-Math.sin(lean) * 1.32, Math.cos(lean) * 1.32, 0], rot);
  put(new THREE.SphereGeometry(0.05, 10, 8), c1, [top.x - Math.sin(lean) * 0.12, top.y + 0.13, 0], [0, 0, 0], [1, 1.5, 1]);
  put(grid(16, 4, (u, v) => { const r = 0.42 * v, a = -u * TAU; return V(Math.cos(a) * r, 0.13 * (1 - v * v) - 0.03, Math.sin(a) * r); }), '#d9be90', [0, 0.02, 0]);
  const wrap = place(cloth, o, turn), R = 1.5, N = 8, drop = (v) => -0.6 * v ** 1.75;
  for (let i = 0; i < N; i++) {
    const col = i % 2 ? c1 : c2, ang = (u) => -((i + u) / N) * TAU, pt = (u, v, push = 0) => { const s = Math.sin(u * Math.PI), a = ang(u), r = R * v * (1 - 0.055 * s * v) + push; return V(Math.cos(a) * r, drop(v) - 0.075 * s * v * v, Math.sin(a) * r); };
    wrap(grid(8, 8, (u, v) => pt(u, 0.13 + v * 0.87), false), col, [top.x, top.y, 0], rot);
    wrap(grid(8, 2, (u, v) => { const p = pt(u, 1); p.y -= v * (0.1 + 0.085 * Math.sin(u * Math.PI)); return p; }, false), i % 2 ? c2 : c1, [top.x, top.y, 0], rot);      // scalloped edge
    wrap(grid(3, 2, (u, v) => { const a = ang(u), r = 0.3 * v; return V(Math.cos(a) * r, 0.075 - 0.075 * v ** 1.6, Math.sin(a) * r); }, false), col, [top.x, top.y, 0], rot);          // little vent on top
    const a = ang(0), e = spot(R * 0.99, a, drop(1) + 0.0), k = spot(R * 0.5, a, drop(0.5) - 0.02), j = spot(0.03, a, -0.72);
    beam(put, [top.x, top.y - 0.02, top.z], k.toArray(), 0.007, '#b9bdc2', true); beam(put, k.toArray(), e.toArray(), 0.007, '#b9bdc2', true); beam(put, j.toArray(), k.toArray(), 0.007, '#b9bdc2', true);
  }
}

// Cloth lying on the sand, following it. `h(x, z)` is the height of the sand.
export function towel(cloth, h, x, z, a, colors) {
  const s = Math.sin(a), c = Math.cos(a), N = 14, pt = (u, v) => {
    const lx = (u - 0.5) * 0.98 + 0.03 * Math.sin(v * 9 + a), lz = (v - 0.5) * 2.0 + 0.025 * Math.sin(u * 8 + a * 3), px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
    return V(px, h(px, pz) + 0.03 + 0.018 * Math.sin(v * 13 + a * 5 + u * 3) * Math.sin(u * 3) + 0.05 * ss(0.12, 0, Math.hypot(u - 1, v - 1)), pz);
  };
  for (let i = 0; i < N; i++) cloth.add(grid(8, 2, (u, v) => pt(u, (i + v) / N), false), colors[[0, 1, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 1, 0][i]]);
  for (const e of [0, 1]) for (let i = 0; i < 16; i++) { const p = pt((i + 0.5) / 16, e), k = e ? 1 : -1; cloth.add(box(0.012, 0.006, 0.07), WHITE, [p.x + s * k * 0.03, p.y, p.z + c * k * 0.03], 1, [0, a, 0]); }
}

export function lounger(solid, cloth, o, turn, color) {
  const put = place(solid, o, turn), soft = place(cloth, o, turn), w = 0.33;
  for (const s of [-1, 1]) {
    put(rbox(0.05, 0.07, 1.95, 0.015), WOOD, [s * w, 0.3, 0]);
    for (const z of [-0.8, 0.35, 0.85]) put(rbox(0.055, 0.32, 0.055, 0.015), WOOD, [s * w, 0.15, z]);
    beam(put, [s * w, 0.31, -0.28], [s * w, 0.78, -0.92], 0.045, WOOD); beam(put, [s * w, 0.3, -0.85], [s * w, 0.62, -0.7], 0.035, WOOD);
  }
  for (let i = 0; i < 9; i++) put(box(0.64, 0.025, 0.09), PLANK[i % 4], [0, 0.34, -0.2 + i * 0.135]);
  const path = (v) => (v < 0.62 ? V(0, 0.4, 0.95 - v / 0.62 * 1.2) : V(0, 0.4 + (v - 0.62) / 0.38 * 0.5, -0.25 - (v - 0.62) / 0.38 * 0.68));
  soft(grid(10, 26, (u, v) => { const p = path(v), a = u * TAU, puff = 0.75 + 0.25 * Math.abs(Math.sin(v * Math.PI * 6)), t = v > 0.62 ? 0.8 : 0, e = v < 0.001 || v > 0.999 ? 0 : 1, y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.6 * 0.05 * puff * e; return V(Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.35 * 0.3, p.y + y * Math.cos(t), p.z + y * Math.sin(t)); }), color);
  soft(grid(10, 6, (u, v) => { const a = u * TAU, r = Math.sin(v * Math.PI) ** 0.4; return V((v - 0.5) * 0.5, Math.cos(a) * 0.055 * r, Math.sin(a) * 0.1 * r); }), WHITE, [0, 0.89, -0.82], [0.85, 0, 0]);
}

export function sideTable(put) {
  put(rod(0.24, 0.035, 18), '#d8c4a0', [0, 0.42, 0]); put(rod(0.03, 0.42, 8), WOOD, [0, 0.21, 0]); put(rod(0.16, 0.03, 14), WOOD, [0, 0.02, 0]);
  put(rod(0.035, 0.14, 12, 0.045), '#f0a13a', [0.06, 0.51, 0.04]); put(rod(0.006, 0.16, 5), '#e8505b', [0.075, 0.61, 0.04], [0, 0, -0.3]);
}

export function cooler(put, c) {
  put(rbox(0.64, 0.34, 0.4, 0.045), c, [0, 0.19, 0]); put(rbox(0.68, 0.1, 0.44, 0.035), WHITE, [0, 0.4, 0]); put(rbox(0.1, 0.07, 0.02, 0.008), '#dfe3e4', [0, 0.35, 0.21]);
  for (const s of [-1, 1]) beam(put, [s * 0.345, 0.3, 0], [s * 0.345, 0.56, 0], 0.012, '#e3e6e7', true);
  beam(put, [-0.345, 0.56, 0], [0.345, 0.56, 0], 0.014, '#e3e6e7', true); put(rbox(0.5, 0.06, 0.012, 0.005), WHITE, [0, 0.2, 0.2]);
}

export function bag(put, c, stripe) {
  put(grid(20, 8, (u, v) => { const a = -u * TAU, k = 0.86 + 0.2 * v, sq = (x) => Math.sign(x) * Math.abs(x) ** 0.6; return V(sq(Math.cos(a)) * 0.27 * k, v * 0.36 + 0.025 * Math.cos(a * 2) * v, sq(Math.sin(a)) * 0.13 * k * (1 - 0.18 * v)); }), (q) => C(Math.abs(q.y - 0.17) < 0.045 ? stripe : c));
  put(rod(0.1, 0.02, 12), '#5b4a3c', [0, 0.32, 0], [0, 0, 0], [2.4, 1, 1.05]);
  for (const s of [-1, 1]) put(new THREE.TorusGeometry(0.12, 0.012, 6, 14, Math.PI), '#e9d9b8', [0, 0.33, s * 0.1], [s * 0.25, 0, 0], [1, 1.2, 1]);
  put(tube([V(-0.2, 0.36, 0), V(-0.05, 0.42, 0.02), V(0.1, 0.38, 0)], [0.05, 0.05], { nu: 8, nv: 6 }), WHITE);       // a rolled towel poking out
}

export function beachBall(put, r) {
  const cs = ['#e8505b', WHITE, '#f2b827', WHITE, '#2f8fc0', WHITE];
  cs.forEach((c, i) => put(grid(5, 14, (u, v) => { const a = -((i + u) / 6) * TAU, t = v * Math.PI; return V(Math.sin(t) * Math.cos(a) * r, Math.cos(t) * r, Math.sin(t) * Math.sin(a) * r); }, false), c, [0, r, 0], [0.5, 0, 0.4]));
}

export const flipflops = (put, c) => { for (const s of [-1, 1]) { put(grid(12, 1, (u, v) => { const a = -u * TAU, k = v ? 1 : 0; return V(Math.cos(a) * 0.05 * k * (1 + 0.12 * Math.sin(a)), 0.03, Math.sin(a) * 0.13 * k); }), c, [s * 0.08, 0, s * 0.03]); put(new THREE.TorusGeometry(0.04, 0.007, 5, 10, Math.PI), WHITE, [s * 0.08, 0.03, s * 0.03 + 0.03], [0.5, 0, 0]); } };

// ---------------------------------------------------------------- lifeguard tower, facing +x

export function tower(put, sign) {
  const deck = 1.62, W = 1.25, red = '#d2452f', board = ['#f1ece0', '#e6dfd0'];
  for (const x of [-1, 1]) for (const z of [-1, 1]) { beam(put, [x * 1.32, -0.35, z * 1.34], [x * 1.08, deck, z * 1.12], 0.14, WOOD); put(rbox(0.34, 0.1, 0.34, 0.03), '#a89b88', [x * 1.31, 0.02, z * 1.33]); }
  for (const s of [-1, 1]) { beam(put, [s * 1.27, 0.3, -1.26], [s * 1.11, 1.45, 1.14], 0.07, WOOD); beam(put, [s * 1.27, 0.3, 1.26], [s * 1.11, 1.45, -1.14], 0.07, WOOD); beam(put, [-1.2, 0.35, s * 1.27], [1.1, 1.45, s * 1.14], 0.07, WOOD); }
  put(rbox(3.1, 0.12, 0.12, 0.03), WOOD, [0.18, deck - 0.02, -1.22]); put(rbox(3.1, 0.12, 0.12, 0.03), WOOD, [0.18, deck - 0.02, 1.22]);
  for (let i = 0; i < 14; i++) put(rbox(0.215, 0.06, 2.9, 0.014), PLANK[(i * 3) % 4], [-1.3 + i * 0.232, deck + 0.06, 0]);
  // cabin: overlapping boards with corner posts
  const y0 = deck + 0.09, H = 1.62, cx = -0.3;
  for (let i = 0; i < 9; i++) for (const [w, d, x, z] of [[0.05, 2.0, -1.0, 0], [2.0, 0.05, 0, 1.0], [2.0, 0.05, 0, -1.0]]) put(box(w, 0.2, d), i < 2 ? red : board[i % 2], [cx + x, y0 + 0.09 + i * 0.18, z], [z ? Math.sign(z) * 0.09 : 0, 0, x ? 0.09 : 0]);
  for (let i = 0; i < 4; i++) put(box(0.05, 0.2, 2.0), i < 2 ? red : board[i % 2], [cx + 1.0, y0 + 0.09 + i * 0.18, 0], [0, 0, -0.09]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) put(rbox(0.11, H + 0.05, 0.11, 0.02), WHITE, [cx + x, y0 + H / 2, z]);
  // front window under a propped-up shutter, and one on each side
  put(box(0.04, 0.78, 1.9), '#2b4753', [cx + 0.96, y0 + 1.12, 0]); put(box(0.02, 0.5, 0.5), '#6f97a6', [cx + 0.985, y0 + 1.2, -0.52], [0.35, 0, 0]);
  for (const z of [-0.94, -0.32, 0.32, 0.94]) put(rbox(0.08, 0.84, 0.07, 0.015), WHITE, [cx + 1.0, y0 + 1.12, z]);
  put(rbox(0.16, 0.06, 2.06, 0.02), WHITE, [cx + 1.03, y0 + 0.74, 0]);
  put(rbox(0.62, 0.045, 1.96, 0.015), red, [cx + 1.3, y0 + 1.62, 0], [0, 0, 0.18]); for (const s of [-1, 1]) beam(put, [cx + 1.02, y0 + 1.1, s * 0.9], [cx + 1.55, y0 + 1.62, s * 0.9], 0.03, '#c9ccd0', true);
  for (const s of [-1, 1]) { put(rbox(0.96, 0.66, 0.05, 0.015), WHITE, [cx, y0 + 1.08, s * 1.02]); put(box(0.82, 0.52, 0.06), '#2b4753', [cx, y0 + 1.08, s * 1.025]); put(box(0.045, 0.52, 0.07), WHITE, [cx, y0 + 1.08, s * 1.03]); }
  // hipped roof with a real thickness
  const roof = (r0, r1, y, h, c) => put(grid(4, 1, (u, v) => { const a = -(Math.round(u * 4) / 4) * TAU - Math.PI / 4, r = v ? r1 : r0; return V(Math.cos(a) * r * 1.414, y + v * h, Math.sin(a) * r * 1.414); }, false).toNonIndexed(), c, [cx + 0.1, y0 + H, 0]);
  put(rbox(3.0, 0.1, 3.0, 0.03), WHITE, [cx + 0.1, y0 + H + 0.08, 0]);
  for (let i = 0; i < 7; i++) roof(1.58 - i * 0.2, 1.36 - i * 0.2, 0.13 + i * 0.115, 0.13, i % 2 ? '#c23f2b' : '#d2452f');
  put(rbox(0.36, 0.1, 0.36, 0.03), '#a93725', [cx + 0.1, y0 + H + 0.97, 0]);
  if (sign) sign(cx + 1.62, y0 + H + 0.09);
  // rail round the front deck
  const rail = (a, b) => { for (const h of [0.45, 0.88]) beam(put, [a[0], y0 + h, a[1]], [b[0], y0 + h, b[1]], h > 0.8 ? 0.07 : 0.045, WHITE); };
  for (const [x, z] of [[1.76, -1.38], [1.76, -0.42], [1.76, 0.42], [1.76, 1.38], [0.85, -1.38], [0.85, 1.38], [-1.35, -1.38], [-1.35, 1.38]]) put(rbox(0.075, 0.95, 0.075, 0.015), WHITE, [x, y0 + 0.45, z]);
  rail([1.76, -1.38], [1.76, -0.42]); rail([1.76, 0.42], [1.76, 1.38]); for (const s of [-1, 1]) rail([-1.35, s * 1.38], [1.76, s * 1.38]);
  // steps down to the sand
  for (const s of [-1, 1]) { beam(put, [1.8, deck, s * 0.4], [3.1, -0.15, s * 0.4], 0.08, WOOD); beam(put, [1.78, y0 + 0.88, s * 0.44], [3.05, 0.72, s * 0.44], 0.05, WHITE); put(rbox(0.06, 0.95, 0.06, 0.015), WHITE, [3.05, 0.28, s * 0.44]); }
  for (let i = 0; i < 7; i++) put(rbox(0.24, 0.045, 0.8, 0.012), PLANK[i % 4], [1.96 + i * 0.165, deck - 0.12 - i * 0.225, 0]);
  // ring, rescue board, flag
  lifebuoy(put, [1.83, y0 + 0.48, -0.92]);
  const flag = (y, c) => put(grid(10, 1, (u, v) => V(-0.07 * Math.sin(u * 6) * u, y + (1 - v) * 0.24 - u * 0.05, u * 0.8), false), c, [-1.1, 0, 1.12]);
  put(rod(0.03, 3.4, 8, 0.02), '#e9ebec', [-1.1, y0 + 2.3, 1.12]); put(new THREE.SphereGeometry(0.045, 8, 6), '#f2b827', [-1.1, y0 + 4.02, 1.12]); flag(y0 + 3.7, '#d2452f'); flag(y0 + 3.46, '#f2c230');
}
export const lifebuoy = (put, pos) => put(new THREE.TorusGeometry(0.26, 0.075, 10, 32).rotateY(Math.PI / 2), (q) => C(((Math.atan2(q.y - pos[1], q.z - pos[2]) / TAU + 1.0625) * 8) % 2 < 1 ? '#d2452f' : WHITE), pos);

// ---------------------------------------------------------------- beach hut, facing +z

export function hut(put, color, k) {
  const c = C(color), light = C(WHITE), W = 1.9, D = 2.1, H = 1.95, y0 = 0.32, peak = 0.95, style = k % 3;
  for (const x of [-0.8, 0.8]) for (const z of [-0.9, 0.9]) put(rbox(0.18, 0.7, 0.18, 0.03), '#8b7355', [x, 0.05, z]);
  for (let i = 0; i < 12; i++) put(rbox(0.17, 0.06, D + 1.0, 0.012), PLANK[(i + k) % 4], [-0.99 + i * 0.18, y0 - 0.03, 0.4]);
  for (const s of [-1, 0, 1]) put(rbox(0.9 - Math.abs(s) * 0.0, 0.05, 0.22, 0.012), PLANK[(s + 2) % 4], [0, y0 - 0.02 - (s + 2) * 0.085, D / 2 + 0.88 + (s + 1) * 0.2]);
  // walls of upright boards, the front ones reaching up into the gable
  const N = 11, bw = W / N;
  for (let i = 0; i < N; i++) {
    const x = -W / 2 + bw * (i + 0.5), h = H + peak * (1 - Math.abs(x) / (W / 2 + 0.1)) - 0.04, col = style === 1 ? c : i % 2 ? c : light;
    for (const s of [-1, 1]) put(rbox(bw * 0.97, h, 0.06, 0.012), col, [x, y0 + h / 2, s * D / 2]);
  }
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) put(rbox(0.06, H, D / 12 * 0.97, 0.012), style === 1 ? c : i % 2 ? c : light, [s * W / 2, y0 + H / 2, -D / 2 + D / 12 * (i + 0.5)]);
  for (const s of [-1, 1]) put(rbox(0.1, H, 0.1, 0.02), light, [s * W / 2, y0 + H / 2, D / 2]);
  // double doors
  const door = style === 1 ? light : c.clone().multiplyScalar(0.62);
  put(rbox(1.02, 1.66, 0.06, 0.015), light, [0, y0 + 0.82, D / 2 + 0.03]);
  for (const s of [-1, 1]) {
    put(rbox(0.43, 1.54, 0.05, 0.012), door, [s * 0.222, y0 + 0.79, D / 2 + 0.055]); put(box(0.29, 0.5, 0.02), '#38535e', [s * 0.222, y0 + 1.2, D / 2 + 0.083]); put(box(0.025, 0.5, 0.03), light, [s * 0.222, y0 + 1.2, D / 2 + 0.085]); put(box(0.29, 0.025, 0.03), light, [s * 0.222, y0 + 1.2, D / 2 + 0.085]);
    put(rbox(0.29, 0.56, 0.02, 0.008), door.clone().lerp(light, 0.18), [s * 0.222, y0 + 0.48, D / 2 + 0.08]); put(new THREE.SphereGeometry(0.022, 8, 6), '#d9b35a', [s * 0.045, y0 + 0.82, D / 2 + 0.1]);
  }
  put(rod(0.17, 0.05, 20).rotateX(Math.PI / 2), light, [0, y0 + H + 0.28, D / 2 + 0.04]); put(rod(0.12, 0.06, 20).rotateX(Math.PI / 2), '#38535e', [0, y0 + H + 0.28, D / 2 + 0.045]);
  // roof in overlapping rows, with a carved edge at the front
  const tilt = Math.atan2(peak, W / 2 + 0.06), len = Math.hypot(peak, W / 2) + 0.3, rc = C(['#a5573c', '#5f7480', '#8a6a50'][style]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6 * len - 0.02, col = rc.clone().multiplyScalar(0.92 + (i % 2) * 0.14); put(rbox(len / 6 + 0.05, 0.05, D + 0.62, 0.014), col, [s * Math.cos(tilt) * t, y0 + H + peak + 0.08 - Math.sin(tilt) * t, 0.06], [0, 0, -s * (tilt - 0.07)]); }
    put(rbox(len, 0.13, 0.05, 0.012), light, [s * Math.cos(tilt) * len / 2, y0 + H + peak + 0.02 - Math.sin(tilt) * len / 2, D / 2 + 0.38], [0, 0, -s * tilt]);
    for (let i = 0; i < 7; i++) { const t = (i + 0.6) / 7 * len; put(rod(0.062, 0.035, 10).rotateX(Math.PI / 2), light, [s * Math.cos(tilt) * t - 0.0, y0 + H + peak - 0.065 - Math.sin(tilt) * t, D / 2 + 0.38]); }
  }
  put(rbox(0.12, 0.08, D + 0.66, 0.02), rc.clone().multiplyScalar(0.8), [0, y0 + H + peak + 0.13, 0.06]); put(rod(0.03, 0.34, 8, 0.01), light, [0, y0 + H + peak + 0.3, D / 2 + 0.36]); put(new THREE.SphereGeometry(0.05, 10, 8), light, [0, y0 + H + peak + 0.24, D / 2 + 0.36]);
}

// ---------------------------------------------------------------- thatched bar, facing +z

export function bar(put) {
  const thatch = [C('#c9a562'), C('#a98548'), C('#dcbd7c')];
  for (const x of [-1.75, 1.75]) for (const z of [-1.1, 1.1]) { put(rod(0.09, 2.7, 10, 0.075), '#8d6d4b', [x, 1.25, z]); for (const y of [0.9, 1.9]) put(rod(0.098, 0.06, 10), '#d9c08c', [x, y, z]); }
  for (const s of [-1, 1]) { beam(put, [-1.95, 2.42, s * 1.1], [1.95, 2.42, s * 1.1], 0.11, '#8d6d4b'); beam(put, [s * 1.75, 2.42, -1.2], [s * 1.75, 2.42, 1.2], 0.11, '#8d6d4b'); }
  // counter faced with bamboo
  for (let i = 0; i < 34; i++) put(rod(0.05, 0.98, 7), ['#cfae6c', '#bd9a58', '#dabd80'][i % 3], [-1.68 + i * 0.1018, 0.5, 0.95]);
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) put(rod(0.05, 0.98, 7), ['#bd9a58', '#cfae6c'][i % 2], [s * 1.7, 0.5, 0.88 - i * 0.1]);
  put(rbox(3.75, 0.08, 0.62, 0.025), '#9c7046', [0, 1.03, 0.92]); put(rbox(3.6, 0.05, 0.05, 0.015), '#8d6d4b', [0, 0.72, 1.02]);
  // back shelf with bottles and fruit
  put(rbox(3.4, 1.9, 0.06, 0.02), '#7c5d40', [0, 1.05, -1.08]);
  for (const y of [1.12, 1.62]) { put(rbox(3.2, 0.05, 0.26, 0.015), '#b58c5c', [0, y, -0.92]); for (let i = 0; i < 13; i++) { const x = -1.42 + i * 0.235, c = ['#3f8f6a', '#e0a92e', '#c4566f', '#4d8fb8', '#f1ebdc'][(i * 3 + y * 10 | 0) % 5], h = 0.2 + (i % 3) * 0.04; put(rod(0.045, h, 10), c, [x, y + 0.03 + h / 2, -0.9]); put(rod(0.018, 0.09, 8), c, [x, y + 0.06 + h, -0.9]); } }
  for (let i = 0; i < 5; i++) put(new THREE.SphereGeometry(0.07, 10, 8), i % 2 ? '#f0a13a' : '#e8c93e', [1.2 + (i % 3) * 0.12, 1.13 + (i > 2 ? 0.1 : 0), 0.86 + (i % 2) * 0.1]);
  for (const x of [-1.1, -0.5, 0.35]) { put(rod(0.04, 0.17, 10, 0.055), ['#e8505b', '#f0a13a', '#6cc0a8'][(x * 10 + 11 | 0) % 3], [x, 1.155, 0.98]); put(rod(0.006, 0.2, 5), WHITE, [x + 0.02, 1.27, 0.98], [0, 0, -0.25]); }
  // stools
  for (const x of [-1.2, -0.4, 0.4, 1.2]) { put(rbox(0.36, 0.06, 0.36, 0.025), '#b58c5c', [x, 0.72, 1.65]); for (const a of [-1, 1]) for (const b of [-1, 1]) beam(put, [x + a * 0.17, 0, 1.65 + b * 0.17], [x + a * 0.12, 0.7, 1.65 + b * 0.12], 0.035, '#8d6d4b', true); put(new THREE.TorusGeometry(0.17, 0.012, 5, 14).rotateX(Math.PI / 2), '#8d6d4b', [x, 0.26, 1.65]); }
  // thatch: ragged skirts, each hanging over the one below
  for (let i = 0; i < 6; i++) {
    const t = i / 6, y = 2.4 + t * 1.42, w = mix(2.5, 0.7, t), d = mix(1.85, 0.12, t);
    put(grid(72, 3, (u, v) => { const a = -u * TAU, sq = (x) => Math.sign(x) * Math.abs(x) ** 0.55, hem = v < 0.01 ? (n1(u * 9 % 1, i * 0.31) - 0.5) * 0.22 : 0, k = mix(1.04, 0.74, v) + 0.012 * Math.sin(u * 72 * Math.PI); return V(sq(Math.cos(a)) * w * k, y + v * 0.42 - 0.1 + hem, sq(Math.sin(a)) * (d + 0.0) * k); }), (q) => thatch[0].clone().lerp(thatch[1], n1(q.x * 2.3, q.z * 2.3 + q.y)).lerp(thatch[2], n1(q.x * 5.1 + 0.3, q.z * 4.7) * 0.6));
  }
  put(rbox(1.5, 0.13, 0.26, 0.05), '#a98548', [0, 3.98, 0]);
}

// ---------------------------------------------------------------- toys, boards, fences

export function castle(put) {
  const S = C('#cda66e'), D = C('#a57e4b'), tone = (q, n) => D.clone().lerp(S, ss(-0.2, 0.8, n.y) * 0.6 + n1(q.x * 1.7, q.z * 1.7 + q.y) * 0.5);
  put(grid(40, 7, (u, v) => { const a = -u * TAU, r = 1.0 * (1 - v) ** 0.55 * (1 + 0.09 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 7)); return V(Math.cos(a) * r, -0.05 + 0.3 * ss(0, 0.62, v), Math.sin(a) * r); }), tone);
  const keep = (x, z, r, h, n) => {
    put(grid(20, 6, (u, v) => { const a = -u * TAU, k = r * (1.16 - 0.2 * v + (v > 0.82 ? 0.1 : 0)); return V(Math.cos(a) * k, v * h, Math.sin(a) * k); }), tone, [x, 0.22, z]); put(rod(r * 1.0, 0.02, 18), tone, [x, 0.22 + h - 0.015, z]);
    for (let i = 0; i < n; i++) { const a = i / n * TAU; put(rbox(r * 0.42, 0.075, r * 0.3, 0.015), tone, [x + Math.cos(a) * r * 0.95, 0.25 + h, z + Math.sin(a) * r * 0.95], [0, -a + Math.PI / 2, 0]); }
  };
  for (const [x, z] of [[-0.44, -0.4], [0.44, -0.4], [-0.44, 0.42], [0.44, 0.42]]) keep(x, z, 0.135, 0.42, 7);
  keep(0, -0.05, 0.23, 0.68, 9);
  for (const [x, z, w, r] of [[0, -0.4, 0.72, 0], [0, 0.42, 0.72, 0], [-0.44, 0, 0.66, Math.PI / 2], [0.44, 0, 0.66, Math.PI / 2]]) { put(rbox(w, 0.26, 0.12, 0.025), tone, [x, 0.34, z], [0, r, 0]); for (let i = 0; i < 4; i++) { const k = (i - 1.5) * 0.15; put(rbox(0.075, 0.07, 0.125, 0.012), tone, [x + Math.cos(r) * k, 0.5, z - Math.sin(r) * k], [0, r, 0]); } }
  put(grid(12, 1, (u, v) => { const a = u * Math.PI; return V(Math.cos(a) * 0.08 * v, Math.sin(a) * 0.15 * v, 0); }, false), '#5f4529', [0, 0.24, 0.487]);
  for (const [x, y, z, c] of [[0, 1.02, -0.05, '#e8505b'], [0.44, 0.76, 0.42, '#2f8fc0']]) { put(rod(0.008, 0.26, 5), WHITE, [x, y, z]); put(grid(2, 1, (u, v) => V(u * 0.15, (v - 0.5) * 0.1 * (1 - u), 0), false), c, [x, y + 0.08, z]); put(grid(2, 1, (u, v) => V(u * 0.15, (0.5 - v) * 0.1 * (1 - u), 0), false), c, [x, y + 0.08, z]); }
  for (const [x, z] of [[0.72, 0.5], [-0.75, 0.15], [0.55, -0.7]]) put(new THREE.SphereGeometry(0.05, 8, 6), WHITE, [x, 0.13, z], [0, x * 4, 0], [1.2, 0.55, 1]);
}
export function bucket(put, c, spade) {
  put(grid(20, 5, (u, v) => { const a = -u * TAU, r = mix(0.13, 0.185, v) + (v > 0.9 ? 0.012 : 0); return V(Math.cos(a) * r, v * 0.32, Math.sin(a) * r); }), c); put(rod(0.17, 0.02, 16), '#c49b67', [0, 0.27, 0]);
  put(new THREE.TorusGeometry(0.19, 0.009, 6, 20, Math.PI), WHITE, [0, 0.3, 0], [1.1, 0, 0]);
  beam(put, [0.45, 0.0, 0.1], [0.6, 0.42, 0.02], 0.016, spade, true); put(rbox(0.12, 0.028, 0.028, 0.01), spade, [0.602, 0.43, 0.02]); put(rbox(0.13, 0.17, 0.02, 0.008), spade, [0.43, 0.02, 0.11], [0.05, 0.2, -0.34]);
}

// A surfboard standing on its tail, seen from +x. Real outline, thickness and curve.
export function surfboard(put, L, W, c, stripe, pos, rot) {
  const wide = (t) => W * Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.07) ** 0.88) ** 0.62, curve = (t) => 0.13 * Math.max(0, t - 0.5) ** 2 * 4 * 0.6 + 0.05 * Math.max(0, 0.25 - t) * 2, m = new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(1, 1, 1));
  const shell = (k, half, from, to) => grid(18, 26, (u, v) => { const t = mix(from, to, v), a = -u * TAU, w = wide(t) * half; return V(Math.cos(a) * 0.032 * k * Math.min(1, w * 14) - curve(t), t * L, Math.sin(a) * w); });
  put(shell(1, 1, 0, 1).applyMatrix4(m), c); put(shell(1.06, 0.16, 0.02, 0.985).applyMatrix4(m), stripe);
  for (const t of [0.7, 0.74]) put(grid(10, 1, (u, v) => { const y = t + v * 0.02; return V(0.0345 - curve(y), y * L, (0.5 - u) * wide(y) * 1.5); }, false).applyMatrix4(m), stripe);
  for (const z of [-0.09, 0, 0.09]) put(grid(3, 3, (u, v) => V(-0.03 - v * 0.11, 0.16 + u * 0.1 * (1 - v * 0.6) - v * 0.06, z), false).applyMatrix4(m), '#30363c');
}
export function boardRack(put) {
  for (const z of [-0.95, 0.95]) { beam(put, [0.28, -0.1, z], [-0.08, 1.45, z], 0.08, WOOD); beam(put, [-0.45, -0.1, z], [-0.02, 1.45, z], 0.08, WOOD); }
  beam(put, [-0.03, 1.32, -1.1], [-0.03, 1.32, 1.1], 0.07, WOOD); beam(put, [0.2, 0.28, -1.05], [0.2, 0.28, 1.05], 0.06, WOOD);
  for (let i = 0; i < 4; i++) put(rod(0.02, 0.24, 7).rotateZ(Math.PI / 2), PLANK[1], [0.1, 1.32, -0.96 + i * 0.64]);
}

// Posts joined by a sagging rope, along a list of [x, z].
export function ropeFence(p, h, pts) {
  pts.forEach(([x, z], i) => {
    const y = h(x, z), lean = 0.06 * Math.sin(i * 2.7); p.add(rod(0.06, 1.15, 9, 0.052), PLANK[i % 4], [x, y + 0.4, z], 1, [lean, i, lean * 0.7]); p.add(new THREE.SphereGeometry(0.054, 9, 6), PLANK[i % 4], [x, y + 0.97, z], [1, 0.5, 1]);
    if (i) { const a = pts[i - 1], A = V(a[0], h(...a) + 0.8, a[1]), B = V(x, y + 0.8, z), m = A.clone().add(B).multiplyScalar(0.5); m.y -= 0.22; p.add(tube([A, A.clone().lerp(m, 0.55).add(V(0, -0.04, 0)), m, B.clone().lerp(m, 0.55).add(V(0, -0.04, 0)), B], [0.018, 0.018], { nu: 6, nv: 10 }), '#d9c49a'); }
  });
}
export function boardwalk(p, h, x0, x1, z, w) {
  for (let i = 0; i * 0.27 < x1 - x0; i++) { const x = x0 + i * 0.27, y = h(x, z); p.add(rbox(0.25, 0.06, w * (0.97 + 0.05 * n1(i * 0.17, 0.3)), 0.015), PLANK[(i * 3 + (i >> 2)) % 4], [x, y + 0.07, z + 0.04 * Math.sin(i * 1.9)], 1, [0.012 * Math.sin(i * 1.3), 0.02 * Math.sin(i * 2.1), Math.atan2(h(x + 0.2, z) - y, 0.2)]); }
}
export function driftwood(put) {
  put(tube([V(-1.2, 0.05, 0), V(-0.4, 0.12, 0.1), V(0.4, 0.1, -0.05), V(1.15, 0.2, 0.12)], (t) => [mix(0.15, 0.055, t), mix(0.13, 0.05, t)], { nu: 9, nv: 14, fold: (t, a) => 1 + 0.09 * Math.sin(a * 4 + t * 3) }), (q) => C('#b7a68d').lerp(C('#8a7863'), n1(q.x * 0.9, q.y * 3 + q.z * 3)));
  put(tube([V(0.35, 0.12, 0), V(0.55, 0.36, -0.12), V(0.62, 0.6, -0.32)], (t) => [mix(0.055, 0.02, t), mix(0.055, 0.02, t)], { nu: 7, nv: 8 }), '#a5947b'); put(tube([V(-0.5, 0.12, 0.05), V(-0.62, 0.22, 0.3), V(-0.78, 0.25, 0.52)], (t) => [mix(0.05, 0.02, t), mix(0.05, 0.02, t)], { nu: 7, nv: 8 }), '#a5947b');
}

// ---------------------------------------------------------------- boats and birds

// Hull from stern (z = -1) to bow (z = 1): half width, height of the edge and depth of the keel along the way.
const hull = (L, W, H, D, inset = 0, rows = 26) => grid(18, rows, (u, v) => {
  const z = v * 2 - 1, w = Math.max(0.004, W * (1 - Math.max(0, z) ** 2.3) * (1 - 0.24 * Math.max(0, -z) ** 2)) - inset, k = (0.5 - u) * 2, e = Math.sign(k) * Math.abs(k) ** 0.72, y = mix(-D * (1 - 0.75 * Math.max(0, z) ** 3), H * (1 + 0.3 * Math.max(0, z) ** 2 + 0.08 * z * z), Math.abs(k) ** 2.2);
  return V(Math.max(0.003, w) * e, y + inset * (1 - Math.abs(k)), (z * L) / 2 - (inset ? z * inset * 2.2 : 0) + 0.1 * Math.max(0, y) * Math.max(0, z));
}, false);

export function sailboat(solid, cloth, c) {
  const put = place(solid, [0, 0, 0]), soft = place(cloth, [0, 0, 0]);
  put(hull(4.4, 0.74, 0.52, 0.42), (q) => C(q.y < 0.1 ? '#8f3b30' : q.y > 0.3 && q.y < 0.43 ? c : WHITE));
  put(grid(8, 20, (u, v) => { const z = v * 2 - 1, w = 0.72 * (1 - Math.max(0, z) ** 2.3) * (1 - 0.24 * Math.max(0, -z) ** 2), k = (0.5 - u) * 2; return V(w * k, 0.45 * (1 + 0.3 * Math.max(0, z) ** 2) + 0.05 * (1 - k * k), z * 2.18); }, false), '#c9a676');
  put(rbox(0.82, 0.3, 1.25, 0.09), WHITE, [0, 0.62, 0.35]); for (const s of [-1, 1]) for (const z of [0.05, 0.38, 0.7]) put(rbox(0.03, 0.11, 0.2, 0.01), '#38535e', [s * 0.41, 0.65, z]); put(rbox(0.6, 0.12, 0.85, 0.03), '#7a5c40', [0, 0.52, -1.2]);
  put(rod(0.045, 5.1, 9, 0.028), '#e4e2da', [0, 3.0, 0.55]); beam(put, [0, 1.12, 0.5], [0, 1.08, -1.75], 0.032, '#e4e2da', true); beam(put, [0, 5.4, 0.55], [0, 0.66, 2.2], 0.008, '#8d979c', true); beam(put, [0, 5.4, 0.55], [0, 0.6, -2.1], 0.008, '#8d979c', true);
  for (const s of [-1, 1]) beam(put, [0, 4.2, 0.55], [s * 0.68, 0.5, 0.4], 0.008, '#8d979c', true);
  // sails, with a bellied curve and a coloured panel
  const main = (a, b, col) => soft(grid(8, 5, (u, v0) => { const v = mix(a, b, v0), roach = 0.16 * Math.sin(v * Math.PI); return V(0.34 * Math.sin(u * 2.6) * Math.sin(Math.min(1, 0.25 + v) * Math.PI * 0.8) * (1 - v * 0.4), 1.18 + 4.05 * v, 0.48 - u * (2.12 * (1 - v) + roach)); }, false), col);
  main(0, 0.3, '#f6f1e5'); main(0.3, 0.46, c); main(0.46, 0.72, '#f6f1e5'); main(0.72, 1, '#efe8d8');
  soft(grid(8, 12, (u, v) => { const f = V(0, mix(0.8, 4.75, v), mix(2.12, 0.78, v)), w = 1.72 * (1 - v); return V(f.x - 0.3 * Math.sin(u * 2.5) * Math.sin(Math.min(1, 0.3 + v) * Math.PI * 0.75), f.y - u * 0.12 * (1 - v), f.z - u * w); }, false), (q) => C(q.y > 3.55 ? c : '#f6f1e5'));
  soft(grid(4, 1, (u, v) => V(0.05 * Math.sin(u * 5), 5.42 + (1 - v) * 0.18 * (1 - u * 0.6) + u * 0.04, -u * 0.5), false), c, [0, 0, 0.55]);
}

export function rowboat(put, c) {
  put(hull(3.0, 0.62, 0.46, 0.2), (q) => C(q.y > 0.36 ? WHITE : c)); const inner = hull(3.0, 0.62, 0.46, 0.2, 0.045), ix = inner.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } inner.computeVertexNormals(); put(inner, '#b48b5e');
  for (const s of [-1, 1]) put(tube(Array.from({ length: 9 }, (_, i) => { const z = i / 4 - 1; return V(s * 0.62 * (1 - Math.max(0, z) ** 2.3) * (1 - 0.24 * Math.max(0, -z) ** 2), 0.47 * (1 + 0.3 * Math.max(0, z) ** 2 + 0.08 * z * z), z * 1.5 + 0.05 * Math.max(0, z)); }), [0.032, 0.032], { nu: 7, nv: 18 }), '#8d6d4b');
  for (const [z, w] of [[-0.95, 0.9], [-0.1, 1.14], [0.75, 0.86]]) put(rbox(w, 0.045, 0.24, 0.014), '#c9a676', [0, 0.3, z]);
  for (const s of [-1, 1]) { beam(put, [s * 0.2, 0.42, -1.15], [s * 0.34, 0.44, 1.1], 0.022, '#d8c4a0', true); put(rbox(0.13, 0.025, 0.46, 0.01), '#d8c4a0', [s * 0.35, 0.445, 1.25]); }
}

const gullWing = matte({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
export function gull() {
  const g = new THREE.Group(), p = new Parts(), put = place(p, [0, 0, 0]);
  put(tube([V(0, 0, -0.34), V(0, 0.0, -0.1), V(0, 0.01, 0.14), V(0, 0.05, 0.3)], (t) => [mix(0.03, 0.1, ss(0, 0.45, t)) * mix(1, 0.62, ss(0.6, 1, t)), mix(0.025, 0.1, ss(0, 0.45, t)) * mix(1, 0.62, ss(0.6, 1, t))], { nu: 10, nv: 12, out: V(0, 1, 0) }), '#f6f4ee');
  put(new THREE.SphereGeometry(0.07, 12, 9), '#f6f4ee', [0, 0.07, 0.33], [0, 0, 0], [0.9, 0.95, 1.1]); put(new THREE.ConeGeometry(0.022, 0.11, 7).rotateX(Math.PI / 2), '#eba23c', [0, 0.06, 0.44]);
  for (const s of [-1, 1]) put(new THREE.SphereGeometry(0.011, 6, 5), '#22262b', [s * 0.052, 0.09, 0.37]);
  put(grid(6, 2, (u, v) => V((u - 0.5) * mix(0.07, 0.24, v), 0.005, -0.3 - v * 0.17), false), '#f6f4ee'); put(grid(6, 2, (u, v) => V((0.5 - u) * mix(0.07, 0.24, v), 0.004, -0.3 - v * 0.17), false), '#e4e3dd');
  g.add(p.build({ cast: false }));
  for (const s of [-1, 1]) {
    const w = new Parts(), wing = new THREE.Group();       // rises to the wrist, then sweeps back to a dark tip
    w.add(grid(16, 4, (u, v) => { const x = u * 0.95, bend = u < 0.42 ? u * 0.3 : 0.126 - (u - 0.42) * 0.16, front = u < 0.42 ? 0.13 + u * 0.14 : 0.189 - (u - 0.42) * 0.55, chord = 0.25 * (1 - u ** 3.2) + 0.012; return V(s * (0.05 + x), 0.04 + bend + 0.025 * Math.sin(v * Math.PI), front - v * chord); }, false), (q) => C('#cfd4d8').lerp(C('#2f343b'), ss(0.76, 0.84, Math.abs(q.x))).lerp(C('#f6f4ee'), ss(-0.03, -0.09, q.z) * ss(0.75, 0.6, Math.abs(q.x)) * 0.8));
    wing.add(w.build({ cast: false, material: gullWing })); wing.userData.s = s; g.add(wing);
  }
  return g;
}

export function buoy(put) {
  put(rod(0.34, 0.34, 14, 0.28), '#d2452f', [0, 0.1, 0]); put(rod(0.28, 0.5, 14, 0.09), '#d2452f', [0, 0.52, 0]); put(rod(0.2, 0.14, 14, 0.15), WHITE, [0, 0.52, 0]); put(rod(0.02, 0.4, 6), '#5d666b', [0, 0.95, 0]); put(new THREE.SphereGeometry(0.06, 8, 6), '#f2c230', [0, 1.18, 0]);
}
