// A lighter version of a shape for where nobody can see the difference (its shadow, or far away). Points close together that face the
// same way, and have the same colour if `color` is given, become one. It reuses the same points, so all it gives back is a new index.
export function simplify({ position: P, normal: N, color: K, stride = 3 }, index, from, to, cell) {
  const at = new Map(), n = P.length / 3, group = new Int32Array(n).fill(-1), sum = [], count = [], best = [], near = [];
  for (let i = from; i < to; i++) {
    const v = index ? index[i] : i; if (group[v] >= 0) continue;
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], c = typeof cell === 'function' ? cell(y) : cell;
    let key = (Math.floor(x / c) + 2048) + (Math.floor(y / c) + 2048) * 4096 + (Math.floor(z / c) + 2048) * 16777216;
    key = key * 8 + (N[v * 3] > 0 ? 1 : 0) + (N[v * 3 + 1] > 0 ? 2 : 0) + (N[v * 3 + 2] > 0 ? 4 : 0);
    if (K) key = key * 512 + Math.min(7, Math.floor(Math.sqrt(K[v * stride]) * 8)) * 64 + Math.min(7, Math.floor(Math.sqrt(K[v * stride + 1]) * 8)) * 8 + Math.min(7, Math.floor(Math.sqrt(K[v * stride + 2]) * 8));
    let g = at.get(key); if (g === undefined) { g = count.length; at.set(key, g); count.push(0); sum.push(0, 0, 0); best.push(-1); near.push(1e9); }
    group[v] = g; count[g]++; sum[g * 3] += x; sum[g * 3 + 1] += y; sum[g * 3 + 2] += z;
  }
  for (let v = 0; v < n; v++) {                        // whoever is closest to the middle speaks for the group
    const g = group[v]; if (g < 0) continue;
    const d = (P[v * 3] - sum[g * 3] / count[g]) ** 2 + (P[v * 3 + 1] - sum[g * 3 + 1] / count[g]) ** 2 + (P[v * 3 + 2] - sum[g * 3 + 2] / count[g]) ** 2;
    if (d < near[g]) { near[g] = d; best[g] = v; }
  }
  const out = [];
  for (let i = from; i < to; i += 3) {
    const [a, b, c] = index ? [index[i], index[i + 1], index[i + 2]] : [i, i + 1, i + 2], p = group[a], q = group[b], r = group[c];
    if (p !== q && q !== r && p !== r) out.push(best[p], best[q], best[r]);
  }
  return out;
}
