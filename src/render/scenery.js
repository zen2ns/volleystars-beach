// Plants on the beach: palms and grass.
import * as THREE from 'three';
import { V, grid, ss } from './shapes.js';

const C = (c) => new THREE.Color(c);

// Trunk goes into `solid`, fronds into `leaf`.
export function palm(solid, leaf, x, y0, z, h, bend, s) {
  const bark = C('#8a6f55'), dark = C('#5e4a3a'), line = (t) => V(x + Math.sin(bend) * h * t * t * 0.9, y0 + h * t * (1 - 0.06 * Math.abs(bend) * t), z);
  solid.add(grid(9, 26, (u, v) => {
    const c = line(v), a = u * Math.PI * 2, ring = (v * 26) % 2 < 1 ? 1.07 : 0.96, r = (0.22 - 0.09 * v + 0.12 * Math.exp(-v * 16)) * s * ring;
    return V(c.x + Math.cos(-a) * r, c.y, c.z + Math.sin(-a) * r);
  }), (q) => bark.clone().lerp(dark, 0.55 * (Math.sin((q.y - y0) / h * 26 * Math.PI) > 0 ? 1 : 0.2)));
  const top = line(1), g1 = C('#5f8f35'), g2 = C('#2f6a33'), old = C('#a48a45');
  for (let i = 0; i < 13; i++) {
    const a = i * 2.39996 + x, lift = [0.95, 0.35, -0.15][i % 3], len = (2.5 + (i % 4) * 0.22) * s, dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x);
    const mid = (t) => top.clone().addScaledVector(dir, len * t * (1 - 0.16 * t)).add(V(0, len * (lift * t * 0.75 - t * t * (0.62 + lift * 0.42)), 0));
    const pos = [], idx = [], L = 15;
    const tri = (p1, p2, p3) => { const k = pos.length / 3; for (const q of [p1, p2, p3]) pos.push(q.x, q.y, q.z); idx.push(k, k + 1, k + 2); };
    for (let j = 0; j < L; j++) {
      const t = 0.08 + (j / L) * 0.92, m = mid(t), m2 = mid(Math.min(1, t + 0.055)), w = len * 0.31 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.86)) ** 0.7;
      const ahead = mid(Math.min(1, t + 0.02)).sub(m).normalize();
      for (const k of [-1, 1]) tri(m, m2, m.clone().addScaledVector(side, k * w).addScaledVector(ahead, w * 0.55).add(V(0, -w * 0.42, 0)));
      tri(m.clone().addScaledVector(side, 0.018), m.clone().addScaledVector(side, -0.018), mid(Math.min(1, t + 1 / L)));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const tone = g1.clone().lerp(g2, (i * 0.37) % 1).lerp(old, i % 3 === 2 ? 0.4 : 0);
    leaf.add(g, tone, [0, 0, 0], 1, [0, 0, 0], (q) => Math.min(1, q.distanceTo(top) / len) ** 2);
  }
  for (let i = 0; i < 4; i++) solid.ball('#5b3d26', [top.x + Math.cos(i * 1.7) * 0.2 * s, top.y - 0.14, top.z + Math.sin(i * 1.7) * 0.2 * s], 0.13 * s);
}

export function grass(leaf, x, y, z, s, seed) {
  const pos = [], idx = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + seed, r = 0.07 * s * (i % 3), h = (0.5 + ((i * 0.37 + seed) % 1) * 0.45) * s, w = 0.022 * s, bx = Math.cos(a) * r, bz = Math.sin(a) * r, k = pos.length / 3, out = 0.3 * s;
    pos.push(bx - Math.sin(a) * w, 0, bz + Math.cos(a) * w, bx + Math.sin(a) * w, 0, bz - Math.cos(a) * w, bx + Math.cos(a) * out * 0.35 - Math.sin(a) * w * 0.8, h * 0.6, bz + Math.sin(a) * out * 0.35 + Math.cos(a) * w * 0.8, bx + Math.cos(a) * out, h, bz + Math.sin(a) * out);
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const lo = C('#7d7a42'), hi = C('#b9b36a');
  leaf.add(g, (q) => lo.clone().lerp(hi, ss(0, 0.6 * s, q.y - y)), [x, y, z], 1, [0, 0, 0], (q) => (q.y / s) * 0.35);
}
