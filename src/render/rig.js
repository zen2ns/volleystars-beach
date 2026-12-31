// The skeleton everybody shares: where the joints are and which bones move which part.
import * as THREE from '../../vendor/three.module.js';      // the full path, because background threads cannot use the short name
import { ss } from './shapes.js';

export const HIP = 0.84, KNEE = 0.45, ANKLE = 0.085, WAIST = 0.98, SH = [0.17, 1.325], ELBOW = 1.07, WRIST = 0.825, NECK = 1.43;
export const HEAD = [0, 1.618, 0.018], HS = 0.15;     // head centre and half its height
export const B = { hips: 0, chest: 1, head: 2, halfL: 3, armL: 4, foreL: 5, halfR: 6, armR: 7, foreR: 8, thighL: 9, shinL: 10, footL: 11, thighR: 12, shinR: 13, footR: 14, mouthL: 15, mouthR: 16, lip: 17, browL: 18, browR: 19 };

export const has = (l, x) => (l.extras || []).includes(x);
export const C = (c) => new THREE.Color(c);
export const only = (b) => () => [b, 1];
export const shoulderX = (l) => SH[0] * (0.55 + 0.45 * l.build) * (l.f ? 0.9 : 1);

export const torsoW = (p) => { const k = ss(0.9, 1.08, p.y); return [B.hips, 1 - k, B.chest, k]; };
export const neckW = (p) => { const k = ss(1.41, 1.485, p.y); return [B.chest, 1 - k, B.head, k]; };
export const armW = (S) => (p) => {
  const inner = Math.max(ss(0.15, 0.1, Math.abs(p.x)), ss(1.35, 1.4, p.y)), low = ss(ELBOW + 0.05, ELBOW - 0.05, p.y), arm = ss(1.345, 1.25, p.y) * (1 - inner);
  return [B.chest, inner, B['half' + S], Math.max(0, 1 - inner - arm), B['arm' + S], arm * (1 - low), B['fore' + S], arm * low];
};
export const legW = (S) => (p) => {
  const up = ss(0.79, 0.93, p.y), low = ss(KNEE + 0.06, KNEE - 0.06, p.y), ft = ss(0.12, 0.07, p.y);
  return [B.hips, up, B['thigh' + S], (1 - up) * (1 - low), B['shin' + S], (1 - up) * low * (1 - ft), B['foot' + S], (1 - up) * low * ft];
};
