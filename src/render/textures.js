// Procedural noise and the normal maps made from it. Nothing is downloaded: it is all worked out at start-up.
import * as THREE from 'three';

const SIZE = 256;
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

// Smooth noise that repeats every `cells` steps, so textures tile without a seam.
export function tileNoise(cells, seed) {
  const r = rng(seed), g = Float32Array.from({ length: cells * cells }, r);
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * cells, y = (((v % 1) + 1) % 1) * cells, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    const f = a * a * (3 - 2 * a), h = b * b * (3 - 2 * b), at = (p, q) => g[(q % cells) * cells + (p % cells)];
    return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - h) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * h;
  };
}
// Layers of noise, each twice as fine and half as strong.
export function fbm(cells, seed, octaves = 4) {
  const n = Array.from({ length: octaves }, (_, i) => tileNoise(cells << i, seed + i * 71));
  return (u, v) => { let s = 0, a = 0.5; for (const f of n) { s += f(u, v) * a; a *= 0.5; } return s; };
}

// Height field -> normal map (height kept in the alpha channel).
function normalMap(height, strength, size = SIZE) {
  const h = new Float32Array(size * size), d = new Uint8Array(size * size * 4);
  let lo = 1e9, hi = -1e9;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const v = height(x / size, y / size); h[y * size + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y - 1) - at(x, y + 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    d[i] = (dx / l) * 127.5 + 127.5; d[i + 1] = (dy / l) * 127.5 + 127.5; d[i + 2] = (1 / l) * 127.5 + 127.5; d[i + 3] = ((at(x, y) - lo) / (hi - lo)) * 255;
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const once = (f) => { let t; return () => (t ||= f()); };

// Sand: grains, soft lumps, and old footprints and scuffs.
export const sandNormal = once(() => {
  const lump = fbm(5, 11, 4), grain = tileNoise(128, 5), r = rng(99);
  const dents = Array.from({ length: 26 }, () => ({ x: r(), y: r(), a: r() * 6.3, s: 0.028 + r() * 0.03, d: 0.16 + r() * 0.2 }));
  return normalMap((u, v) => {
    let h = lump(u, v) * 0.75 + grain(u, v) * 0.045;
    for (const p of dents) {
      let dx = u - p.x, dy = v - p.y; dx -= Math.round(dx); dy -= Math.round(dy);
      const c = Math.cos(p.a), s = Math.sin(p.a), a = (dx * c + dy * s) / (p.s * 1.9), b = (dy * c - dx * s) / p.s, q = a * a + b * b;
      if (q < 4) h += p.d * (Math.exp(-(q - 1.3) * (q - 1.3) * 3) * 0.35 - Math.exp(-q * 1.6));   // a dip with a raised rim
    }
    return h;
  }, 9, 512);
});
// Wind ripples across the dunes.
export const rippleNormal = once(() => {
  const w = fbm(4, 31, 3);
  return normalMap((u, v) => { const s = Math.sin((v * 14 + w(u, v) * 2.6) * Math.PI * 2); return s * 0.5 + 0.12 * Math.sin(s * 2); }, 2.2);
});
export const waterNormal = once(() => {
  const a = fbm(6, 7, 4), b = fbm(9, 23, 3);
  return normalMap((u, v) => 1 - Math.abs(a(u, v) * 2 - 1) * 0.9 + b(u, v) * 0.5, 7);
});
// Knitted sports fabric.
export const weaveNormal = once(() => normalMap((u, v) => {
  const x = u * 32, y = v * 32 + (Math.floor(x) % 2) * 0.5;
  return Math.sqrt(Math.max(0, 1 - ((x % 1) * 2 - 1) ** 2)) * 0.6 + Math.sqrt(Math.max(0, 1 - ((y % 1) * 2 - 1) ** 2)) * 0.4;
}, 1.6));
// Plain layered noise for shaders: four different patterns in r, g, b, a.
export const noiseTexture = once(() => {
  const f = [fbm(4, 3, 5), fbm(8, 17, 4), fbm(16, 29, 3), tileNoise(128, 41)], d = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) for (let c = 0; c < 4; c++) d[(y * SIZE + x) * 4 + c] = f[c](x / SIZE, y / SIZE) * 255;
  const t = new THREE.DataTexture(d, SIZE, SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
});
