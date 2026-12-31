// Small modelling kit: tubes, sculpted spheres, and a body made of coloured pieces that bend with bones.
import { simplify } from './simplify.js';
import * as THREE from '../../vendor/three.module.js';      // the full path, because background threads cannot use the short name
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const g2 = (x, y, wx, wy) => Math.exp(-(x * x) / (wx * wx) - (y * y) / (wy * wy));

// How finely everything is built. Lower is more low-poly.
let q = 1;
export const setDetail = (v) => { q = v; };
const cut = (n, least) => Math.max(Math.min(n, least), Math.round(n * q));

export function grid(nu, nv, f, closed = true) {
  const pos = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(p.x, p.y, p.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal;                       // hide the seam
  if (closed) for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu, m = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, m.x, m.y, m.z); n.setXYZ(b, m.x, m.y, m.z); }
  return g;
}

// Radius keyframes: profile([t, across, thick], ...)
export const profile = (...k) => (t) => {
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { const a = k[i - 1], b = k[i], s = ss(a[0], b[0], t); return [mix(a[1], b[1], s), mix(a[2], b[2], s)]; }
  return k[k.length - 1].slice(1);
};

// A rounded tube through points. `fold(t, angle)` scales the skin of it (cloth folds); `open` leaves a gap at the front. `out` is the direction of the "thick" radius.
export function tube(pts, rad, { nu = 12, nv = 10, out = V(0, 0, 1), cap = 0.5, fold = null, open = 0 } = {}) {
  nu = cut(nu, 6); nv = cut(nv, 2);
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), fr = [];
  for (let j = 0; j <= nv; j++) {
    const p = c.getPoint(j / nv), T = c.getTangent(j / nv), o = typeof out === 'function' ? out(p) : out;
    const N = o.clone().addScaledVector(T, -o.dot(T)).normalize();
    fr.push({ p, T, N, B: V(0, 0, 0).crossVectors(T, N).normalize() });
  }
  return grid(nu, nv + 4, (u, vv) => {
    const j0 = Math.round(vv * (nv + 4)) - 2, j = clamp(j0, 0, nv);
    let k = 1, push = 0;
    if (j0 < 0) { k = j0 === -2 ? 0.001 : 0.72; push = -cap * (j0 === -2 ? 1 : 0.68); }
    if (j0 > nv) { k = j0 === nv + 2 ? 0.001 : 0.72; push = cap * (j0 === nv + 2 ? 1 : 0.68); }
    const f = fr[j], [a, b] = typeof rad === 'function' ? rad(j / nv) : rad, th = open ? Math.PI / 2 + open + u * (Math.PI * 2 - open * 2) : u * Math.PI * 2;
    if (fold) k *= fold(j / nv, th);
    return f.p.clone().addScaledVector(f.B, Math.cos(th) * a * k).addScaledVector(f.N, Math.sin(th) * b * k).addScaledVector(f.T, push * Math.min(a, b));
  }, !open);
}

// A ball sculpted by f(direction) -> point.
export const sculpt = (nu, nv, f) => grid(cut(nu, 8), cut(nv, 6), (u, v) => {
  const th = v * Math.PI, ph = u * Math.PI * 2 + Math.PI;
  return f(V(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)));
});

export function blob(pos, scale, rot = [0, 0, 0], nu = 12, nv = 9) {
  const m = new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), Array.isArray(scale) ? V(...scale) : V(scale, scale, scale));
  return new THREE.SphereGeometry(1, cut(nu, 6), cut(nv, 5)).deleteAttribute('uv').applyMatrix4(m);
}
export function hoop(pos, r, t, scale = [1, 1, 1], rot = [0, 0, 0], arc = Math.PI * 2) {
  const m = new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...scale));
  return new THREE.TorusGeometry(r, t, cut(8, 5), cut(24, 14), arc).deleteAttribute('uv').applyMatrix4(m);
}

// Gathers pieces into one mesh. Each piece has a colour (one, or chosen face by face so panels have
// crisp edges), bone weights by point, and a kind of surface: [roughness, light through it, cloth].
export const KIND = { skin: [0.55, 1, 0], hair: [0.68, 0.06, 0], cloth: [0.88, 0.15, 1], denim: [0.9, 0.1, 0.8], tight: [0.7, 0.05, 0.35], shiny: [0.25, 0, 0], eye: [0.5, 0, 0] };
export class Skin {
  constructor() { const set = () => ({ pos: [], nor: [], col: [], si: [], sw: [], surf: [] }); this.core = set(); this.extra = set(); this.kind = 'skin'; this.minor = false; }      // minor pieces (curls, buttons) cast no shadow of their own
  add(g, color, weight, xform = null) {
    if (xform) g.applyMatrix4(xform);
    const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array, k = KIND[this.kind], O = this.minor || this.kind === 'eye' || this.kind === 'shiny' ? this.extra : this.core;
    const corner = (j) => ({ p: V(0, 0, 0).fromBufferAttribute(p, j), n: V(0, 0, 0).fromBufferAttribute(n, j) });
    const tri = (a, b, d, c) => {
      if (a.p.distanceToSquared(b.p) < 1e-12 || b.p.distanceToSquared(d.p) < 1e-12 || a.p.distanceToSquared(d.p) < 1e-12) return;
      for (const e of [a, b, d]) {
        const w = weight(e.p);
        O.pos.push(e.p.x, e.p.y, e.p.z); O.nor.push(e.n.x, e.n.y, e.n.z); const h = c || color(e.p); O.col.push(h.r, h.g, h.b); O.surf.push(...k);
        for (let i = 0; i < 4; i++) { O.si.push(w[i * 2] ?? 0); O.sw.push(w[i * 2 + 1] ?? 0); }
      }
    };
    const blend = this.kind === 'skin' || this.kind === 'hair' || this.kind === 'denim';           // skin and hair shade softly from point to point
    if (typeof color !== 'function' || blend) {
      const c = typeof color === 'function' ? null : new THREE.Color(color), all = Array.from({ length: p.count }, (_, j) => corner(j));
      for (let i = 0; i < ix.length; i += 3) tri(all[ix[i]], all[ix[i + 1]], all[ix[i + 2]], c);
      g.dispose();
      return this;
    }
    // Four-sided patches: where the colour changes inside one, cut it along the change.
    const at = (Q, u, v) => { const w = [(1 - u) * (1 - v), (1 - u) * v, u * (1 - v), u * v], r = { p: V(0, 0, 0), n: V(0, 0, 0) }; Q.forEach((c, i) => { r.p.addScaledVector(c.p, w[i]); r.n.addScaledVector(c.n, w[i]); }); return r; };
    const far = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.045, M = 5;
    for (let i = 0; i < ix.length; i += 6) {
      const Q = [corner(ix[i]), corner(ix[i + 1]), corner(ix[i + 2]), corner(ix[i + 4])];      // (0,0) (0,1) (1,0) (1,1)
      const quad = (u0, v0, u1, v1, c) => { const a = at(Q, u0, v0), b = at(Q, u0, v1), d = at(Q, u1, v0), e = at(Q, u1, v1); tri(a, b, d, c); tri(b, e, d, c); };
      const cell = []; for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) cell.push(color(at(Q, (x + 0.5) / M, (y + 0.5) / M).p));
      const c = (x, y) => cell[y * M + x];
      let alongU = false, alongV = false;
      for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { if (far(c(x, y), c(0, y))) alongU = true; if (far(c(x, y), c(x, 0))) alongV = true; }
      if (!alongU && !alongV) { quad(0, 0, 1, 1, color(at(Q, 0.5, 0.5).p)); continue; }
      // the exact place where it changes between two samples
      const edge = (f, a, b) => { const ca = f(a); for (let s = 0; s < 6; s++) { const m = (a + b) / 2; if (far(f(m), ca)) b = m; else a = m; } return (a + b) / 2; };
      const strips = (get, probe, put) => { let from = 0; for (let x = 1; x <= M; x++) if (x === M || far(get(x), get(x - 1))) { const to = x === M ? 1 : edge(probe, (x - 0.5) / M, (x + 0.5) / M); put(from, to, get(x - 1)); from = to; } };
      if (!alongU) strips((y) => c(0, y), (v) => color(at(Q, 0.5, v).p), (a, b, k2) => quad(0, a, 1, b, k2));
      else if (!alongV) strips((x) => c(x, 0), (u) => color(at(Q, u, 0.5).p), (a, b, k2) => quad(a, 0, b, 1, k2));
      else for (let x = 0; x < M; x++) strips((y) => c(x, y), (v) => color(at(Q, (x + 0.5) / M, v).p), (a, b, k2) => quad(x / M, a, (x + 1) / M, b, k2));
    }
    g.dispose();
    return this;
  }
  // One triangle of the continuous body. Corners are { p, n }; colour is one colour or a colour per corner.
  tri(vs, color, kind, weight) {
    const O = this.minor ? this.extra : this.core, k = KIND[kind];
    for (const v of vs) {
      const c = typeof color === 'function' ? color(v) : color, w = weight(v);
      O.pos.push(v.p.x, v.p.y, v.p.z); O.nor.push(v.n.x, v.n.y, v.n.z); O.col.push(c.r, c.g, c.b); O.surf.push(...k);
      for (let i = 0; i < 4; i++) { O.si.push(w[i * 2] ?? 0); O.sw.push(w[i * 2 + 1] ?? 0); }
    }
  }
  // Corners that are alike in every way are shared, which makes a person about five times lighter to store and draw.
  pack() {
    const all = (k) => this.core[k].concat(this.extra[k]), P = all('pos'), N = all('nor'), K = all('col'), F = all('surf'), I = all('si'), W = all('sw'), n = P.length / 3;
    const size = 1 << Math.ceil(Math.log2(n * 2)), table = new Int32Array(size).fill(-1), index = new Uint32Array(n), first = [];
    const same = (a, b) => { for (let c = 0; c < 3; c++) if (Math.abs(P[a * 3 + c] - P[b * 3 + c]) > 1e-6 || Math.abs(N[a * 3 + c] - N[b * 3 + c]) > 0.02 || Math.abs(K[a * 3 + c] - K[b * 3 + c]) > 1e-4 || F[a * 3 + c] !== F[b * 3 + c]) return false; for (let c = 0; c < 4; c++) if (I[a * 4 + c] !== I[b * 4 + c] || Math.abs(W[a * 4 + c] - W[b * 4 + c]) > 1e-4) return false; return true; };
    for (let i = 0; i < n; i++) {
      let h = (Math.imul(Math.round(P[i * 3] * 1e5), 73856093) ^ Math.imul(Math.round(P[i * 3 + 1] * 1e5), 19349663) ^ Math.imul(Math.round(P[i * 3 + 2] * 1e5), 83492791)) & (size - 1);
      while (table[h] >= 0 && !same(first[table[h]], i)) h = (h + 1) & (size - 1);
      if (table[h] < 0) { table[h] = first.length; first.push(i); }
      index[i] = table[h];
    }
    const parts = {}, put = (name, from, w, T) => { const a = new T(first.length * w); first.forEach((v, j) => { for (let c = 0; c < w; c++) a[j * w + c] = from[v * w + c]; }); parts[name] = [a, w]; };
    put('position', P, 3, Float32Array); put('normal', N, 3, Float32Array); put('color', K, 3, Float32Array); put('surf', F, 3, Float32Array); put('skinWeight', W, 4, Float32Array); put('skinIndex', I, 4, Uint16Array);
    // after the full body: a lighter one for far away (finer at the face), and a light one that only casts the shadow
    const pick = { position: parts.position[0], normal: parts.normal[0], color: parts.color[0] }, big = this.core.pos.length / 3;
    const far = simplify(pick, index, 0, n, (y) => (y > 1.42 ? 0.017 : 0.03)), shade = simplify({ ...pick, color: null }, index, 0, big, 0.045);
    const all3 = new (first.length < 65536 ? Uint16Array : Uint32Array)(n + far.length + shade.length); all3.set(index); all3.set(far, n); all3.set(shade, n + far.length);
    return { parts, index: all3, full: n, far: far.length, shade: shade.length };
  }
}
// The thing to draw, from packed numbers.
export function skinMesh({ parts, index, full, far, shade }, material, skeleton) {
    const g = new THREE.BufferGeometry();
    for (const [name, [a, w]] of Object.entries(parts)) g.setAttribute(name, new THREE.BufferAttribute(a, w));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    const m = new THREE.SkinnedMesh(g, material);
    m.castShadow = m.receiveShadow = true; 
    m.ranges = { full: [0, full], far: [full, far], shade: [full + far, shade] };
    m.bind(skeleton, new THREE.Matrix4());
    return m;
}

// A strap that follows a surface: `at(direction)` gives the surface, y its height, h half its width.
export const band = (at, y, h, lift, thick) => grid(cut(48, 18), cut(10, 6), (u, v) => {
  const a = -u * Math.PI * 2, c = v * Math.PI * 2, yy = y + h * Math.sin(c), r = Math.sqrt(1 - yy * yy);
  return at(V(Math.sin(a) * r, yy, Math.cos(a) * r)).multiplyScalar(lift + thick * Math.cos(c));
});

// Part of a ball between two edges, each an angle from the top. Used where an edge must be clean.
export const sheet = (nu, nv, from, to, f) => grid(cut(nu, 14), cut(nv, 6), (u, v) => {
  const ph = u * Math.PI * 2 - Math.PI, th = mix(from(ph), to(ph), v);
  return f(V(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)), v);
});
