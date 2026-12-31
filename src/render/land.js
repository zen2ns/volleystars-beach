// Everything far away: the bay curving round to a wooded headland with a small town and a lighthouse, an island, and
// blue mountains in the haze behind.
import * as THREE from 'three';
import { V, clamp, grid, mix, ss } from './shapes.js';
import { Parts } from './matte.js';
import { matte } from './surface.js';
import { HAZE } from './sky.js';
import { fbm, tileNoise } from './textures.js';

const C = (c) => new THREE.Color(c), LEVEL = -0.42;
const soft = fbm(4, 51, 4), fine = tileNoise(16, 63), wood = fbm(6, 87, 3);
const at = (n, x, z, size) => n(x / size + 0.37, z / size + 0.61);

// The range of hills: [x, z, height, half width], from inland on the left round to the tip of the headland.
const RANGE = [[-190, 40, 26, 62], [-165, -30, 32, 60], [-128, -92, 34, 56], [-78, -132, 28, 46], [-28, -150, 23, 40], [22, -146, 19, 33], [58, -132, 15, 24], [82, -119, 9.5, 14]];
// Where the water starts: straight along our beach, then sweeping out to the headland.
const coast = (z) => 13 + 66 * ss(-58, -122, z) + 3 * Math.sin(z * 0.09) * ss(-60, -80, z);

export function landHeight(x, z) {
  let hill = 0;
  for (let i = 1; i < RANGE.length; i++) {
    const a = RANGE[i - 1], b = RANGE[i], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz));
    const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) / mix(a[3], b[3], t);
    if (d < 1) hill = Math.max(hill, mix(a[2], b[2], t) * (1 - d * d) ** 1.35);
  }
  const folds = at(soft, x, z, 150) - 0.47, small = at(soft, x, z, 47) - 0.47;
  hill = Math.max(0, hill * (1 + folds * 1.5) + small * Math.min(hill, 9) * 0.9);
  const in1 = coast(z) - x, base = Math.min(1.1, in1 * 0.11) + ss(20, 70, in1) * 1.6 * ss(-70, -110, z);
  const rear = ss(-13, -30, x) * 3.2 * ss(-120, -90, z);
  return Math.max(-3, base) + rear + hill - 4 * ss(-95, -86, z) * ss(-80, -72, x);          // ducks under the beach we stand on
}

const steep = (h, x, z) => Math.hypot(h(x + 1.5, z) - h(x - 1.5, z), h(x, z + 1.5) - h(x, z - 1.5)) / 3;
const GRASS = C('#7f9a4d'), MEADOW = C('#a3ab62'), FOREST = C('#4c7440'), ROCK = C('#b09a80'), DARK = C('#84715f'), SAND = C('#ead2a0');
function ground(h) {
  return (q, n) => {
    const y = q.y - LEVEL, c = GRASS.clone().lerp(MEADOW, ss(0.4, 0.62, at(soft, q.x, q.z, 60))).lerp(FOREST, ss(0.44, 0.56, at(wood, q.x, q.z, 70)) * 0.85);
    c.lerp(ROCK.clone().lerp(DARK, at(fine, q.x + q.y * 5, q.z, 40)), ss(0.8, 0.66, n.y));
    return c.lerp(SAND, ss(2.3, 1.5, y + (at(fine, q.x, q.z, 90) - 0.5) * 0.8) * ss(0.7, 0.9, n.y));
  };
}

function trees(list) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.86 + 0.28 * fine(v.x * 0.31 + v.y * 0.2, v.z * 0.31); p.setXYZ(i, v.x * k, Math.max(-0.35, v.y) * k, v.z * k); }
  g.computeVertexNormals();
  const m = new THREE.InstancedMesh(g, matte({ roughness: 0.95, facet: 0.25 }), list.length), o = new THREE.Object3D(), c = new THREE.Color(), a = C('#4f7d3c'), b = C('#2f5b37'), d = C('#7d9443');
  list.forEach(([x, y, z, s, k], i) => {
    o.position.set(x, y + s * 0.42, z); o.rotation.y = k * 40; o.scale.set(s, s * (0.85 + k * 0.5), s); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    m.setColorAt(i, c.copy(a).lerp(b, k).lerp(d, k > 0.82 ? 0.7 : 0));
  });
  m.frustumCulled = false;
  return m;
}

// A little house with a pitched roof, seen from a long way off.
function house(p, x, y, z, w, h, d, turn, wall, roof) {
  const c = Math.cos(turn), s = Math.sin(turn), put = (g, col, lx, ly, lz, rot = 0) => p.add(g, col, [x + lx * c + lz * s, y + ly, z - lx * s + lz * c], 1, [0, turn + rot, 0]);
  put(new THREE.BoxGeometry(w, h + 2, d), wall, 0, h / 2 - 1, 0);
  const r = grid(4, 1, (u, v) => { const q = [[-0.58, 0], [0, 0.42], [0, 0.42], [0.58, 0], [0.58, 0]][Math.round(u * 4)]; return V(q[0] * w, q[1] * w, (0.5 - v) * d * 1.14); }, false);
  put(r, roof, 0, h - 0.04 * w, 0);
  const gable = new THREE.BufferGeometry(); gable.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, 0, w * 0.36, 0], 3)); gable.setIndex([0, 1, 2]); gable.computeVertexNormals();
  put(gable, wall, 0, h, d / 2); put(gable, wall, 0, h, -d / 2, Math.PI);
  const pane = new THREE.BoxGeometry(w * 0.15, h * 0.24, 0.1), floors = h > 4 ? [0.3, 0.72] : [0.52];
  for (const f of floors) for (const k of [-0.27, 0, 0.27]) put(pane, '#51646c', k * w, h * f, d / 2 + 0.03);
}

function island(p, wooded, cx, cz, rx, rz, top, seed) {
  const h = (x, z) => {
    const dx = (x - cx) / rx, dz = (z - cz) / rz, d = Math.hypot(dx, dz) * (1 + (at(soft, x + seed * 31, z, 60) - 0.47) * 0.9);
    return -2.4 + 3.6 * ss(1.06, 0.72, d) + top * Math.max(0, 1 - (d / 0.78) ** 2) ** 1.2 * (0.72 + at(soft, x, z + seed * 17, 38) * 0.62);
  };
  const g = grid(40, 32, (u, v) => { const x = cx + (0.5 - u) * rx * 2.5, z = cz + (v - 0.5) * rz * 2.5; return V(x, h(x, z), z); }, false);
  p.add(up(g), ground(h));
  for (let i = 0; i < 230; i++) {
    const a = i * 2.39996, r = Math.sqrt(i / 230) * 0.74, x = cx + Math.cos(a) * r * rx, z = cz + Math.sin(a) * r * rz, k = fine(i * 0.137, seed * 0.3), y = h(x, z);
    if (y > 1.6 && k > 0.26 && steep(h, x, z) < 0.9) wooded.push([x, y, z, 1.3 + k * 1.5, fine(i * 0.31, 0.5)]);
  }
}
// Heightfields are always seen from above, whichever way round their grid was laid.
function up(g) {
  const n = g.attributes.normal, ix = g.index.array; let s = 0; for (let i = 0; i < n.count; i++) s += n.getY(i);
  if (s < 0) { for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals(); }
  return g;
}

// Pale mountains, drawn flat because the air between hides everything but their outline.
function mountains() {
  const g = new THREE.Group();
  for (const [r, top, seed, col, from, to] of [[285, 58, 5, '#a9c4d2', -2.75, -0.62], [262, 38, 9, '#93b3c0', -2.95, -0.86]]) {
    const n = 150, pos = [], cols = [], ix = [], hue = C(col);
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = mix(from, to, t), end = ss(0, 0.12, t) * ss(1, 0.7, t);
      const y = top * end * (0.22 + 1.05 * (soft(t * 0.9 + seed * 0.13, seed * 0.21) - 0.2) + 0.16 * (soft(t * 3.4, seed * 0.4) - 0.47));
      for (const [k, w] of [[-4, 0.72], [Math.max(-3, y * 0.45), 0.34], [Math.max(-2, y), 0]]) { pos.push(Math.cos(a) * r, k, Math.sin(a) * r); hue.clone().lerp(HAZE, w).toArray(cols, cols.length); }
      if (i < n) for (const j of [0, 1]) { const q = i * 3 + j; ix.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); b.setIndex(ix);
    const m = new THREE.Mesh(b, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = -0.5; g.add(m);
  }
  return g;
}

export function makeLand() {
  const all = new THREE.Group(), p = new Parts(), town = new Parts(), wooded = [];
  p.add(up(grid(112, 92, (u, v) => { const x = mix(-215, 108, u), z = mix(-215, 62, v); return V(x, landHeight(x, z), z); }, false)), ground(landHeight));

  // houses first, so the trees can leave them room
  const homes = [], walls = ['#f5efe2', '#f1dfc0', '#eac9ad', '#f3ead6', '#d9e2df', '#f0d3a2'], roofs = ['#c4683f', '#b5573a', '#cf7d4c', '#a9553d'];
  for (let i = 0; i < 90 && homes.length < 34; i++) {
    const k = fine(i * 0.173, 0.21), row = i % 4, x = -12 + ((i * 7.31) % 62), z = -108 - row * 6.5 - k * 3 + Math.max(0, x - 25) * -0.28, y = landHeight(x, z);
    if (y < 0.9 || y > 13 || homes.some((q) => Math.hypot(q[0] - x, q[1] - z) < 5.6)) continue;
    homes.push([x, z]); house(town, x, y, z, 3.6 + k * 1.6, 3 + ((i * 3) % 4) * 0.85, 4 + k * 1.4, (k - 0.5) * 0.7 + (i % 3 === 0 ? 1.57 : 0), walls[i % 6], roofs[(i * 5) % 4]);
  }
  { // church on the rise behind the town
    const x = 14, z = -131, y = landHeight(x, z); homes.push([x, z], [x + 4, z]);
    house(town, x + 4, y, z, 5, 5, 9, 1.57, '#f7f2e6', '#b5573a');
    town.add(new THREE.BoxGeometry(3, 12, 3), '#f7f2e6', [x - 2, y + 5, z]); town.add(new THREE.ConeGeometry(2.4, 4.6, 4), '#7f8f94', [x - 2, y + 13.3, z], 1, [0, Math.PI / 4, 0]);
    town.add(new THREE.BoxGeometry(1, 1.8, 3.1), '#51646c', [x - 2, y + 8.6, z]);
  }
  { // lighthouse on the point
    const x = 80, z = -118, y = landHeight(x, z) - 0.6; homes.push([x, z]);
    for (let i = 0; i < 6; i++) town.add(new THREE.CylinderGeometry(1.75 - (i + 1) * 0.14, 1.75 - i * 0.14, 2, 16), i % 2 ? '#cf4a35' : '#f7f3ea', [x, y + 1 + i * 2, z]);
    town.add(new THREE.CylinderGeometry(1.5, 1.3, 0.35, 16), '#e9e4d8', [x, y + 12.2, z]); town.add(new THREE.CylinderGeometry(0.72, 0.72, 1.6, 10), '#ffe9a8', [x, y + 13.1, z]);
    town.add(new THREE.ConeGeometry(1.15, 1.3, 14), '#cf4a35', [x, y + 14.5, z]); house(town, x - 5, landHeight(x - 5, z), z + 0.5, 3.4, 2.6, 4, 1.57, '#f7f3ea', '#cf4a35'); homes.push([x - 5, z]);
  }
  // a jetty with a few moored boats
  for (let i = 0; i < 9; i++) town.add(new THREE.BoxGeometry(2, 0.22, 1.9), i % 2 ? '#a58a68' : '#b59a76', [28, 0.55, -99 + i * 2.05]);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) town.add(new THREE.CylinderGeometry(0.14, 0.14, 2.6, 6), '#7a654e', [28 + s, -0.3, -98 + i * 4]);

  // is the top of a tree here in sight from the beach, or behind a ridge?
  const seen = (x, y, z) => { for (let k = 0.3; k < 0.97; k += 0.045) if (landHeight(x * k, 8 + (z - 8) * k) > 5 + (y + 4 - 5) * k) return false; return true; };
  for (let i = 0; i < 9000 && wooded.length < 1500; i++) {
    const x = -200 + ((i * 0.754877) % 1) * 300, z = -172 + ((i * 0.569840) % 1) * 232, y = landHeight(x, z), k = fine(i * 0.271, 0.4);
    if (y < 2.6 || (x > -80 && z > -96) || at(wood, x, z, 70) < 0.44 + k * 0.1 || steep(landHeight, x, z) > 0.85 || homes.some((q) => Math.hypot(q[0] - x, q[1] - z) < 5) || !seen(x, y, z)) continue;
    wooded.push([x, y, z, 1.7 + k * 1.9, fine(i * 0.113, 0.7)]);
  }
  island(p, wooded, 128, -112, 25, 15, 11, 2); island(p, wooded, 158, 18, 22, 17, 9, 5);
  // sea stacks off the point
  for (const [x, z, r, h] of [[95, -112, 2.6, 7], [100.5, -109, 1.7, 4.2], [103, -114, 1.2, 2.6]])
    p.add(grid(12, 7, (u, v) => { const a = -u * Math.PI * 2, k = r * (1.15 - 0.42 * v) * (v > 0.99 ? 0 : 1) * (0.8 + 0.5 * fine(Math.cos(a) * 0.2 + x, Math.sin(a) * 0.2 + v * 0.35)); return V(x + Math.cos(a) * k, -1.5 + (h + 1.5) * Math.min(1, v * 1.06), z + Math.sin(a) * k); }), (q, n) => ROCK.clone().lerp(DARK, 1 - ss(-0.4, 2, q.y)).lerp(GRASS, ss(0.7, 0.95, n.y)));

  all.add(p.build({ cast: false, material: matte({ vertexColors: true, facet: 0.35, roughness: 0.95 }) }), town.build({ cast: false, material: matte({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }) }), trees(wooded), mountains());
  all.traverse((m) => m.layers.enable(1));
  return all;
}
