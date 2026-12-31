// A person from a LOOKS entry, and everything they do. Swap the look, keep everything else.
//
// The match only knows about moments of contact. This file fills in what a body does around them:
// getting ready before the ball comes, reaching for it, following through, watching the play, and
// reacting between points.
import * as THREE from 'three';
import { clamp, ss, mix, setDetail, skinMesh } from './shapes.js';
import { HIP, KNEE, ANKLE, WAIST, SH, ELBOW, NECK, HEAD, HS, B, shoulderX } from './rig.js';
import { SPREAD } from './body.js';
import { make } from './make.js';
import { personMaterial } from './surface.js';
import { CONFIG } from '../config.js';

const material = personMaterial();
const built = new Map();                                // finished models, kept so a new match starts at once
const making = new Map();
// Works on a person right here for up to `ms`. Returns true when they are finished.
function work(look, ms) {
  if (built.has(look)) return true;
  if (!making.has(look)) making.set(look, make(look));
  const job = making.get(look), end = performance.now() + ms;
  setDetail(0.7);
  let r; do r = job.next(); while (!r.done && performance.now() < end);
  setDetail(1);
  if (r.done) { built.set(look, r.value); making.delete(look); }
  return r.done;
}
export const isBuilt = (look) => built.has(look);
// Gets people ready, the first ones first. Call it again and again until they all are. Background threads do the work;
// where the browser has none, it is done here, up to `ms` at a time.
let crew = null;
const asked = new Map();
function hire() {
  crew = [];
  try {
    for (let i = 0; i < Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)); i++) {
      const w = new Worker(new URL('./maker.js', import.meta.url), { type: 'module' });
      w.busy = true;
      w.onmessage = ({ data }) => {
        w.busy = false;
        if (data.ready) return;
        if (!built.has(w.look)) built.set(w.look, data.body);
        asked.delete(w.look); w.look = null;
      };
      w.onerror = () => { if (w.look) asked.delete(w.look); w.terminate(); crew = crew && crew.filter((o) => o !== w); };
      crew.push(w);
    }
  } catch { crew = []; }
}
export function prepare(looks, ms) {
  const left = looks.filter((l) => !built.has(l));
  if (!left.length) return;
  if (!crew) hire();
  if (!crew.length) { work(left[0], ms); return; }
  for (const w of crew) {
    if (w.busy) continue;
    const look = left.find((l) => !asked.has(l));
    if (!look) return;
    try { w.postMessage({ id: 0, look }); w.busy = true; w.look = look; asked.set(look, w); } catch { work(look, ms); }
  }
}
// Everybody is done: let the background threads go.
export function dismiss() { if (crew) for (const w of crew) w.terminate(); crew = null; asked.clear(); }
const AROUND = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 2.1);      // room for any dive or jump, to tell who is out of the picture
function wear(m, skeleton) {
  const c = new THREE.SkinnedMesh(m.geometry, material);
  c.castShadow = c.receiveShadow = true; c.boundingSphere = AROUND;
  const { full, far, shade } = m.ranges, g = m.geometry;               // which version to draw: see pack() in shapes.js
  c.onBeforeShadow = () => g.setDrawRange(...shade);
  c.onBeforeRender = () => g.setDrawRange(...(c.distant ? far : full));
  c.bind(skeleton, new THREE.Matrix4());
  return c;
}
const PALM = 0.735;                                     // height of the palm of a hanging arm
const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), XA = new THREE.Vector3(1, 0, 0);
const [T1, E1, X1, U1, W1] = Array.from({ length: 5 }, () => new THREE.Vector3());
const RISE = CONFIG.player.jumpV / CONFIG.player.g;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// Joint angles. a: upper arm swing (- is forward and up), s: arm out to the side, e: elbow,
// t: thigh (- is forward), k: knee; r/l: right/left. wide: feet apart. plant: 1 keeps feet on the sand.
const REST = { ar: 0.04, al: 0.04, sr: 0.1, sl: 0.1, er: -0.18, el: -0.18, tr: 0, tl: 0, kr: 0.03, kl: 0.03, wide: 0.035, skew: 0, lean: 0, side: 0, twist: 0, nod: 0, tilt: 0, lift: 0, plant: 1, sit: 0 };

export const STILL = { speed: 0, vf: 0, vs: 0, grounded: true, anim: 'idle', animT: 9, ready: 0, calm: 1 };

export class Character {
  constructor(look, team) {
    this.root = new THREE.Group();
    this.setLook(look, team);
    this.cur = { ...REST };
    this.mien = { curl: 0, open: 0, brow: 0, sad: 0 };
    this.run = Math.random() * 6;
    this.phase = Math.random() * 6.28;
    this.habit = Math.floor(Math.random() * 5); this.habitT = Math.random() * 3;
    this.look3 = { yaw: 0, pitch: 0 };
    this.step = { x: 0, z: 0 }; this.sink = 0.032; this.soft = true;
    this.landT = 9; this.air = false; this.move = { f: 0, s: 0 };
  }

  setLook(look, team) {
    this.dispose();
    this.look = look; this.team = team;
    const bones = [], bone = (id, parent, x, y, z = 0) => { const b = new THREE.Bone(); b.position.set(x, y, z); bones[id] = b; if (parent !== null) bones[parent].add(b); return b; };
    const sx = shoulderX(look) - 0.004;
    bone(B.hips, null, 0, HIP); bone(B.chest, B.hips, 0, WAIST - HIP); bone(B.head, B.chest, 0, NECK - WAIST);
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      bone(B['half' + S], B.chest, s * sx, SH[1] - WAIST); bone(B['arm' + S], B.chest, s * sx, SH[1] - WAIST); bone(B['fore' + S], B['arm' + S], 0, ELBOW - SH[1]);
      const lx = s * 0.08 * (0.4 + 0.6 * look.build);
      bone(B['thigh' + S], B.hips, lx, 0); bone(B['shin' + S], B['thigh' + S], 0, KNEE - HIP); bone(B['foot' + S], B['shin' + S], 0, ANKLE - KNEE);
    }
    for (const [id, x, y] of [['mouthL', 0.15, -0.445], ['mouthR', -0.15, -0.445], ['lip', 0, -0.445], ['browL', 0.265, 0.26], ['browR', -0.265, 0.26]]) bone(B[id], B.head, x * HS, HEAD[1] - NECK + y * HS, HEAD[2] + 0.7 * HS);
    this.home = [B.mouthL, B.mouthR, B.lip, B.browL, B.browR].map((i) => bones[i].position.y);
    this.bones = bones;
    this.body = new THREE.Group();
    this.body.add(bones[B.hips]);
    // the body is modelled with arms and legs a little spread: line the bones up with that before joining them
    for (const [S, s] of [['L', 1], ['R', -1]]) { bones[B['arm' + S]].rotation.z = s * SPREAD.arm; bones[B['half' + S]].rotation.z = s * SPREAD.arm / 2; bones[B['thigh' + S]].rotation.z = s * SPREAD.leg; }
    this.body.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(bones);
    work(look, Infinity);
    if (!built.get(look).isMesh) built.set(look, skinMesh(built.get(look), material, this.skeleton));
    this.mesh = wear(built.get(look), this.skeleton);
    this.body.add(this.mesh);
    this.body.scale.setScalar(look.height);
    this.root.add(this.body);
  }

  // Far from the camera a lighter body does.
  set distant(v) { this.mesh.distant = v; }

  dispose() {
    if (!this.body) return;
    this.skeleton.dispose();
    this.root.remove(this.body);
  }

  // s: { speed, vf, vs (forward and sideways speed), grounded, vy, anim, animT, holding, blocking,
  //      ready (0..1 how alert), intent: { kind, left } (the touch coming up), call (seconds since "mine!"),
  //      ball: { f, s, y } (where the ball is, seen from this person), mood }
  pose(s, dt, time) {
    const t = s.animT, H = this.look.height, it = s.intent, left = it ? it.left : 99;
    this.move.f = damp(this.move.f, s.vf || 0, 12, dt); this.move.s = damp(this.move.s, s.vs || 0, 12, dt);
    const vf = this.move.f, vs = this.move.s, sp = Math.hypot(vf, vs), moving = s.grounded && sp > 0.35;
    this.landT = s.grounded ? (this.air ? 0 : this.landT + dt) : this.landT; this.air = !s.grounded;
    this.run += dt * (moving ? 4.6 + sp * 1.35 : 0);
    if ((this.habitT -= dt) < 0) { this.habitT = 2.2 + Math.random() * 3; this.habit = Math.floor(Math.random() * 6); }
    const breathe = Math.sin(time * 1.9 + this.phase), bounce = Math.sin(time * 6.2 + this.phase), sway = Math.sin(time * 0.9 + this.phase);
    let p, snap = 10;

    // ---- standing about: weight on one leg, now and then a stretch, hands on hips, a shake of the arms
    p = { ...REST, ar: 0.05 + breathe * 0.02, al: 0.05 - breathe * 0.02, sr: 0.12, sl: 0.12, er: -0.24, el: -0.24, lean: 0.015 + breathe * 0.012, side: sway * 0.035, skew: sway * 0.035, tr: -0.04 - Math.max(0, sway) * 0.14, kr: 0.05 + Math.max(0, sway) * 0.26, tl: -0.04 - Math.max(0, -sway) * 0.14, kl: 0.05 + Math.max(0, -sway) * 0.26, wide: 0.07, twist: Math.sin(time * 0.55 + this.phase) * 0.06 };
    if (s.calm && !moving) {
      if (this.habit === 0) Object.assign(p, { ar: 0.42, al: 0.42, sr: 0.62, sl: 0.62, er: -1.72, el: -1.72 });                              // hands on hips
      if (this.habit === 1) Object.assign(p, { ar: -0.55, al: -0.55, er: -0.18, el: -0.18, sr: -0.05, sl: -0.05, lean: 0.62, tr: -0.62, tl: -0.62, kr: 0.36, kl: 0.36, nod: -0.4 });   // hands on knees
      if (this.habit === 2) Object.assign(p, { ar: -1.45, er: -0.35, sr: -0.75, al: -1.35, el: -1.6, sl: -0.2, twist: 0.2 });                  // shoulder stretch
      if (this.habit === 3) Object.assign(p, { ar: 0.05 + bounce * 0.16, al: 0.05 - bounce * 0.16, sr: 0.22, sl: 0.22, lift: Math.abs(bounce) * 0.02 });   // loosen up
    }

    // ---- alert: low, weight forward, feet never quite still
    const R = s.ready || 0;
    if (R > 0) {
      const u = { ar: -0.6 + breathe * 0.04, al: -0.6 - breathe * 0.04, sr: 0.24, sl: 0.24, er: -0.92, el: -0.92, tr: -0.66 - Math.max(0, bounce) * 0.09, tl: -0.66 - Math.max(0, -bounce) * 0.09, kr: 1.04 + Math.max(0, bounce) * 0.16, kl: 1.04 + Math.max(0, -bounce) * 0.16, wide: 0.21, lean: 0.4 + breathe * 0.02, side: bounce * 0.025, skew: bounce * 0.02, twist: 0 };
      for (const k in u) p[k] = mix(p[k], u[k], R);
    }

    // ---- moving: run, back-pedal or side-step, whichever way the feet really go
    if (moving) {
      const a = this.run, k = clamp(sp / 5, 0.2, 1), F = clamp(vf / sp, -1, 1), S = clamp(vs / sp, -1, 1), sw = Math.sin(a), low = R * (1 - k * 0.6);
      const st = 0.92 * k * Math.abs(F), up = 0.3 + 1.2 * k, dir = F < 0 ? -1 : 1;
      const arm = (0.25 + 0.95 * k) * Math.abs(F), bent = mix(-0.5, -1.5, k);
      p = { ...REST,
        ar: mix(sw * arm, -0.7, low), al: mix(-sw * arm, -0.7, low), er: bent, el: bent, sr: 0.16 + Math.abs(S) * 0.2, sl: 0.16 + Math.abs(S) * 0.2,
        tr: -sw * st - 0.2 * k - low * 0.4, tl: sw * st - 0.2 * k - low * 0.4,
        kr: 0.2 + low * 0.7 + up * Math.max(0, Math.cos(a) * dir) * mix(0.55, 1, Math.abs(F)), kl: 0.2 + low * 0.7 + up * Math.max(0, -Math.cos(a) * dir) * mix(0.55, 1, Math.abs(F)),
        wide: 0.05 + Math.abs(S) * (0.17 + 0.17 * Math.sin(a * 2)), skew: S * 0.1, side: -S * 0.13 * k,
        lean: 0.3 * k * F + low * 0.3, twist: sw * 0.2 * k * Math.abs(F), lift: Math.abs(Math.cos(a)) * 0.045 * k, plant: 1 };
      snap = 20;
    }

    // ---- a touch is coming: shape up for it in good time
    const near = (from, to) => ss(from, to, left);
    if (it && s.grounded && s.anim !== 'dive') {
      if (it.kind === 'bump' || it.kind === 'low') {
        const k = near(0.75, 0.3), arms = near(0.5, 0.2), deep = it.kind === 'low' ? 0.35 : 0;
        const legs = moving && sp > 1.6 ? 0.3 : 1;
        p.tr = mix(p.tr, -0.92 - deep, k * legs); p.tl = mix(p.tl, -0.92 - deep, k * legs); p.kr = mix(p.kr, 1.46 + deep, k * legs); p.kl = mix(p.kl, 1.46 + deep, k * legs);
        p.wide = mix(p.wide, 0.24, k * legs); p.lean = mix(p.lean, 0.5, k); p.twist = mix(p.twist, 0, arms);
        for (const q of ['r', 'l']) { p['a' + q] = mix(p['a' + q], -0.72, arms); p['e' + q] = mix(p['e' + q], -0.04, arms); p['s' + q] = mix(p['s' + q], -0.31, arms); }
        snap = 17;
      } else if (it.kind === 'set') {
        const k = near(0.8, 0.35), legs = moving && sp > 1.6 ? 0.3 : 1;
        p.tr = mix(p.tr, -0.46, k * legs); p.tl = mix(p.tl, -0.58, k * legs); p.kr = mix(p.kr, 0.86, k * legs); p.kl = mix(p.kl, 0.86, k * legs); p.wide = mix(p.wide, 0.14, k * legs);
        for (const q of ['r', 'l']) { p['a' + q] = mix(p['a' + q], -2.25, k); p['e' + q] = mix(p['e' + q], -1.35, k); p['s' + q] = mix(p['s' + q], 0.34, k); }
        p.lean = mix(p.lean, -0.05, k); snap = 16;
      } else if (it.kind === 'attack') {
        const wind = near(RISE + 0.3, RISE + 0.06);            // last step: sink, arms swing right back
        p.ar = mix(p.ar, 1.3, wind); p.al = mix(p.al, 1.3, wind); p.er = mix(p.er, -0.1, wind); p.el = mix(p.el, -0.1, wind);
        p.tr = mix(p.tr, -0.95, wind); p.tl = mix(p.tl, -0.8, wind); p.kr = mix(p.kr, 1.45, wind); p.kl = mix(p.kl, 1.4, wind); p.lean = mix(p.lean, 0.76, wind); p.sr = mix(p.sr, 0.34, wind); p.sl = mix(p.sl, 0.34, wind);
        if (wind > 0.1) snap = 24;
      } else if (it.kind === 'block') {
        const k = near(1.6, 0.9), sink = near(RISE + 0.3, RISE + 0.08);
        for (const q of ['r', 'l']) { p['a' + q] = mix(p['a' + q], -1.55, k); p['e' + q] = mix(p['e' + q], -1.9, k); p['s' + q] = mix(p['s' + q], 0.22, k); p['t' + q] = mix(p['t' + q], -0.4 - sink * 0.6, k); p['k' + q] = mix(p['k' + q], 0.7 + sink * 0.85, k); }
        p.lean = mix(p.lean, 0.08 + sink * 0.12, k); snap = 16;
      }
    }
    if (s.call < 0.55 && s.grounded && left > 0.6) Object.assign(p, { al: -2.5, el: -0.35, sl: 0.3 });     // "Mine!"

    // ---- in the air
    if (!s.grounded) {
      const rising = (s.vy || 0) > 1.5;
      // a plain jump: arms swing up to help, knees tuck a little
      p = { ...REST, plant: 0, wide: 0.09, lean: 0.06, ar: rising ? -1.5 : -1.15, al: rising ? -1.5 : -1.15, er: -0.75, el: -0.75, sr: 0.34, sl: 0.34, tr: -0.3, tl: -0.14, kr: 0.75, kl: 0.5 };
      if (s.air === 'attack' && !s.blocking) {
        // Attack: both arms throw the body up, then it bends like a bow (chest open, hitting elbow high and far back, heels
        // kicked up, other arm pointing at the ball), and just before the hit the hips and shoulder lead with the hand still behind.
        const v = (s.vy || 0) / CONFIG.player.jumpV, bow = ss(0.85, 0.4, v), whip = it && it.kind === 'attack' ? ss(0.11, 0.02, left) : 0;
        Object.assign(p, { ar: mix(-2.35, -2.6, bow), sr: mix(0.3, 1.02, bow), er: mix(-0.5, -2.05, bow), al: mix(-2.5, -2.75, bow), sl: mix(0.25, 0.08, bow), el: mix(-0.35, -0.06, bow), lean: mix(-0.06, -0.42, bow), tilt: mix(0.04, -0.16, bow), twist: mix(-0.15, -0.82, bow), side: mix(0, 0.12, bow), tr: mix(0.05, 0.52, bow), tl: mix(-0.1, 0.26, bow), kr: mix(0.45, 1.55, bow), kl: mix(0.3, 1.15, bow), wide: 0.1 });
        for (const [q, to] of Object.entries({ twist: 0.05, lean: -0.12, tilt: 0.04, side: 0.2, ar: -2.95, sr: 0.5, er: -1.35, al: -1.7, el: -0.9, tr: 0.1, tl: 0, kr: 1.05, kl: 0.8 })) p[q] = mix(p[q], to, whip);
      }
      if (s.blocking) Object.assign(p, { ar: -2.94, al: -2.94, er: -0.04, el: -0.04, sr: 0.06, sl: 0.06, lean: 0.1, twist: 0, tr: 0.02, tl: 0.06, kr: 0.42, kl: 0.36 });
      if ((s.vy || 0) < (s.blocking ? -4 : -2.5) && s.anim !== 'spike') Object.assign(p, { ar: -0.9, al: -0.9, er: -0.6, el: -0.6, sr: 0.5, sl: 0.5, tr: -0.35, tl: -0.35, kr: 0.45, kl: 0.45, lean: 0.12, twist: 0 });
      snap = s.blocking ? 15 : it && it.kind === 'attack' && left < 0.11 ? 34 : 17;
    } else if (this.landT < 0.34) {                             // knees take the landing
      const k = 1 - ss(0.08, 0.34, this.landT);
      p.tr = mix(p.tr, -0.8, k); p.tl = mix(p.tl, -0.8, k); p.kr = mix(p.kr, 1.4, k); p.kl = mix(p.kl, 1.4, k); p.lean = mix(p.lean, 0.38, k); p.sr = mix(p.sr, 0.5, k); p.sl = mix(p.sl, 0.5, k); snap = 22;
    }

    // ---- the touch itself, and the follow-through after it
    const act = (n, d) => s.anim === n && t < d;
    if (s.holding) { p.ar = p.al = -0.38; p.er = p.el = -0.98; p.sr = p.sl = -0.12; p.twist = 0; snap = 18; }
    if (act('bump', 0.6)) {
      const k = Math.min(1, t / 0.15), out = ss(0.3, 0.6, t);
      const u = { ar: mix(-0.8, -1.35, k), al: mix(-0.8, -1.35, k), er: -0.03, el: -0.03, sr: -0.3, sl: -0.3, lean: mix(0.48, 0.16, k), tr: mix(-0.9, -0.34, k), tl: mix(-0.9, -0.5, k), kr: mix(1.44, 0.6, k), kl: mix(1.44, 0.7, k), wide: 0.2, twist: 0, lift: 0, side: 0 };
      for (const q in u) p[q] = mix(u[q], p[q], out);
      snap = 30;
    }
    if (act('set', 0.65)) {
      const k = Math.min(1, t / 0.14), out = ss(0.36, 0.65, t);
      const u = { ar: mix(-2.35, -2.92, k), al: mix(-2.35, -2.92, k), er: mix(-1.2, -0.06, k), el: mix(-1.2, -0.06, k), sr: 0.14, sl: 0.14, lean: -0.08, tr: mix(-0.4, 0.02, k), tl: mix(-0.4, -0.08, k), kr: mix(0.8, 0.04, k), kl: mix(0.8, 0.1, k), wide: 0.1, twist: 0, lift: s.grounded ? 0.03 * k : 0 };
      for (const q in u) p[q] = mix(u[q], p[q], out);
      snap = 32;
    }
    if (act('spike', 0.62)) {
      // full reach at the hit, then the whole body snaps shut: shoulder through, arm down across the body, legs forward
      const thru = ss(0.025, 0.17, t), out = ss(0.4, 0.62, t), air = s.grounded ? 0 : 1;
      const u = { ar: mix(-3.0, -0.3, thru), er: mix(-0.04, -0.42, thru), sr: mix(0.04, -0.52, thru), al: mix(-1.1, 0.55, thru), el: mix(-1.5, -1.2, thru), sl: mix(0.15, 0.42, thru), lean: mix(0.08, 0.78, thru), tilt: mix(0.02, 0.12, thru) * air, twist: mix(0.22, 0.95, thru), side: mix(0.2, -0.12, thru), nod: 0 };
      if (air) Object.assign(u, { tr: mix(-0.1, -0.92, thru), tl: mix(-0.05, -0.7, thru), kr: mix(0.65, 0.3, thru), kl: mix(0.5, 0.25, thru), wide: 0.13 });
      else Object.assign(u, { tr: 0.32, kr: 0.45, tl: -0.55, kl: 0.6 });
      for (const q in u) p[q] = mix(u[q], p[q] ?? 0, out);
      snap = t < 0.05 ? 70 : 32;
    }
    if (act('serve', 0.95)) {
      if (t < 0.24) Object.assign(p, { al: -2.7, el: -0.08, sl: 0.05, ar: -2.35, er: -2.05, sr: 0.6, lean: -0.2, twist: -0.5, tr: 0.25, kr: 0.35, tl: -0.3, kl: 0.25 });
      else { const f = ss(0.24, 0.42, t); Object.assign(p, { ar: mix(-2.9, -0.5, f), er: -0.12, sr: mix(0.05, -0.25, f), al: mix(-1.2, 0.25, f), el: -0.9, lean: mix(0, 0.45, f), twist: mix(-0.1, 0.55, f), tr: -0.45, kr: 0.6, tl: 0.15, kl: 0.25 }); }
      snap = 28;
    }
    if (act('whiff', 0.55)) { Object.assign(p, { ar: -1.5, al: -1.2, er: -0.1, el: -0.1, sr: 0.1, sl: 0.25, lean: 0.62, side: 0.18, tr: -0.95, kr: 1.3, tl: 0.1, kl: 0.6, wide: 0.24 }); snap = 24; }
    if (s.anim === 'dive') {
      const k = t < 0.5 ? 1 : 1 - ss(0.5, 0.84, t), up = 1 - k;
      p = { ...REST, plant: up * 0.8, tilt: 1.44 * k, ar: mix(-0.9, -2.8, k), al: mix(-0.5, -2.7, k), er: mix(-0.6, -0.08, k), el: mix(-0.6, -0.12, k), sr: 0.02, sl: 0.06, tr: mix(-1.3, 0.16, k), tl: mix(-0.3, -0.12, k), kr: mix(1.7, 0.3, k), kl: mix(1.4, 0.55, k), lean: up * 0.4, lift: -0.68 * k, wide: 0.12 }; snap = 21;
    }

    // ---- between points: everyone in their own way
    const mood = ((s.mood || 0) + this.phase * 10) | 0;
    if (s.anim === 'cheer' && s.grounded) {
      const h = Math.sin(time * 8.5 + this.phase), j = Math.max(0, h), legs = { tr: p.tr, tl: p.tl, kr: p.kr, kl: p.kl, wide: p.wide };
      const kind = mood % 5;
      if (kind === 0) p = { ...REST, ar: -2.75 + h * 0.2, al: -2.75 - h * 0.2, er: -0.4, el: -0.4, sr: 0.35, sl: 0.35, lift: j * 0.19, lean: -0.08 };                 // jumping, both arms up
      else if (kind === 1) p = { ...REST, ar: -1.5 - j * 1.1, er: -1.7 + j * 1.2, al: 0.1, el: -1.3, sr: 0.12, sl: 0.2, lean: 0.12 - j * 0.12, twist: h * 0.15, side: 0.06 };   // fist pump
      else if (kind === 2) { const c = Math.abs(Math.sin(time * 7 + this.phase)); p = { ...REST, ar: -1.25, al: -1.25, er: -0.95, el: -0.95, sr: -0.08 + c * 0.3, sl: -0.08 + c * 0.3, lean: 0.06 }; }   // clapping
      else if (kind === 3) p = { ...REST, ar: -2.85 + j * 0.2, er: -0.12 - j * 0.25, sr: 0.12, al: 0.42, el: -1.72, sl: 0.62, lean: -0.05, twist: 0.1 };                    // one finger to the sky
      else p = { ...REST, ar: -1.0, al: -1.0, er: -1.9 - h * 0.12, el: -1.9 - h * 0.12, sr: 0.45, sl: 0.45, lean: -0.14 + j * 0.08, lift: j * 0.03 };                        // flexing both arms
      if (moving) Object.assign(p, legs, { lift: 0 }); else Object.assign(p, { tr: -0.2 + j * 0.16, tl: -0.2 + j * 0.16, kr: 0.36 - j * 0.24, kl: 0.36 - j * 0.24, wide: 0.12 });
      snap = 14;
    }
    if (s.anim === 'sad' && s.grounded) {
      const kind = mood % 4, legs = { tr: p.tr, tl: p.tl, kr: p.kr, kl: p.kl, wide: p.wide };
      if (kind === 0) p = { ...REST, ar: 0.42, al: 0.42, sr: 0.62, sl: 0.62, er: -1.72, el: -1.72, lean: 0.12, nod: 0.3 };                  // hands on hips
      else if (kind === 1) p = { ...REST, ar: -2.35, al: -2.35, er: -2.25, el: -2.25, sr: 0.5, sl: 0.5, lean: -0.1, nod: -0.05 };           // hands on head
      else if (kind === 2) p = { ...REST, ar: 0.02, al: 0.02, er: -0.1, el: -0.1, lean: 0.24, nod: 0.45, side: 0.05 };                     // shoulders drop
      else { const c = ss(1.1, 0.4, t); p = { ...REST, ar: mix(0.05, -1.0, c), er: mix(-0.2, -1.2, c), sr: mix(0.1, -0.2, c), al: 0.05, el: -0.2, lean: 0.08, twist: c * 0.2, nod: 0.2 }; }   // annoyed swipe
      if (moving) Object.assign(p, legs);
      snap = 8;
    }
    let whirl = 0, thump = null;
    const legsOf = (q) => ({ tr: q.tr, tl: q.tl, kr: q.kr, kl: q.kl, wide: q.wide, plant: q.plant, lift: q.lift, skew: q.skew });
    if (s.anim === 'drop' && s.grounded) {                // dropped it: shoulders sink, a shake of the head, a little kick at the sand
      const T = CONFIG.player.feel.drop, w = ss(0, 0.16, t) * (1 - ss(T - 0.22, T, t)), kick = Math.sin(Math.PI * clamp((t - 0.42) / 0.36));
      const u = { ...REST, lean: 0.4, nod: 0.6, ar: -0.36 + kick * 0.3, al: -0.36 - kick * 0.25, er: -0.14, el: -0.14, sr: 0.03, sl: 0.03, side: -0.04, twist: 0, tr: -0.2 - kick * 0.65, kr: 0.36 - kick * 0.05, tl: -0.2, kl: 0.38, wide: 0.06 };
      if (moving) Object.assign(u, legsOf(p));
      for (const q in u) p[q] = mix(p[q], u[q], w);
      snap = 15;
    }
    if (s.anim === 'angry' && s.grounded) {               // "that was mine!": arms thrown out, then fists shaken with a stamp of the foot
      const T = CONFIG.player.feel.angry, w = ss(0, 0.1, t) * (1 - ss(T - 0.25, T, t)) * ss(0.45, 0.8, left), out = 1 - ss(0.4, 0.55, t), a = Math.sin(t * 24), stamp = Math.sin(Math.PI * clamp((t - 0.5) / 0.26));
      const u = { ...REST, lean: mix(0.24, -0.1, out), twist: mix(a * 0.09, 0, out), ar: mix(-0.55 + a * 0.28, -0.95, out), al: mix(-0.55 - a * 0.28, -0.95, out), er: mix(-1.5, -0.75, out), el: mix(-1.5, -0.75, out), sr: mix(0.3, 0.85, out), sl: mix(0.3, 0.85, out), wide: 0.15, tr: -0.2 - stamp * 0.95, kr: 0.34 + stamp * 1.0, tl: -0.2, kl: 0.34 };
      if (moving) Object.assign(u, legsOf(p));
      for (const q in u) p[q] = mix(p[q], u[q], w);
      snap = 22;
    }
    if (s.anim === 'star' && s.grounded) {                // won it with a spike: one of three quick celebrations
      const legs = legsOf(p), T = CONFIG.player.feel.star, end = ss(T - 0.22, T, t);
      if (s.star === 0) {                                 // a full spin in the air, fist up, landing with both arms high
        const f = clamp((t - 0.18) / 0.56), up = 4 * f * (1 - f), wind = 1 - ss(0.12, 0.22, t), land = ss(0.7, 0.8, t), dip = land * (1 - ss(0.8, 1.0, t));
        whirl = ss(0, 1, f) * Math.PI * 2;
        p = { ...REST, plant: up > 0.02 ? 0 : 1, lift: up * 0.46, wide: mix(0.05, 0.2, land), lean: wind * 0.4 - land * 0.08 + dip * 0.2, tr: -wind * 0.85 - up * 0.75 - land * 0.18 - dip * 0.5, kr: 0.05 + wind * 1.45 + up * 1.35 + land * 0.3 + dip * 0.8, tl: -wind * 0.85 - up * 0.1 - land * 0.18 - dip * 0.5, kl: 0.05 + wind * 1.45 + up * 0.55 + land * 0.3 + dip * 0.8,
          ar: mix(mix(-2.9, 0.7, wind), -2.65, land), er: mix(-0.2, -0.1, land), sr: mix(0.08, 0.5, land), al: mix(mix(-0.9, 0.7, wind), -2.65, land), el: mix(-1.7, -0.1, land), sl: mix(0.2, 0.5, land), nod: -0.25 };
        snap = 26;
      } else if (s.star === 1) {                          // down on both knees, leaning back, pumping both fists
        const b = Math.sin(t * 17), k = ss(0.02, 0.2, t) * (1 - end);
        p = { ...REST, plant: 1 - k, lift: k * (0.075 - KNEE), wide: 0.17, tr: 0.12 * k, tl: 0.12 * k, kr: 1.5 * k, kl: 1.5 * k, lean: -0.34 * k - b * 0.05, ar: -1.0 - b * 0.4, al: -1.0 - b * 0.4, er: -1.85 + b * 0.22, el: -1.85 + b * 0.22, sr: 0.42, sl: 0.42, nod: -0.45 };
        snap = 18;
      } else {                                            // thumps their chest twice, then points to the sky
        thump = moving ? null : { w: ss(0, 0.12, t) * (1 - ss(0.5, 0.6, t)), z: 0.33 };
        const th = Math.max(0, Math.sin(clamp(t / 0.56) * Math.PI * 4 - Math.PI / 2)), pt = ss(0.56, 0.7, t), h = Math.sin((t - 0.6) * 15) * pt; if (thump) thump.z -= th * 0.17;
        p = { ...REST, ar: mix(-0.82, -2.95, pt), er: mix(-1.75 - th * 0.5, -0.06, pt), sr: mix(0.15 - th * 0.6, 0.14, pt), al: mix(0.25, 0.42, pt), el: mix(-0.5, -1.7, pt), sl: mix(0.3, 0.62, pt), lean: mix(0.06 + th * 0.1, -0.12, pt), twist: mix(-0.12, 0.12, pt), tr: -0.24, tl: -0.24, kr: 0.44 - Math.max(0, h) * 0.3, kl: 0.44 - Math.max(0, h) * 0.3, wide: 0.17, lift: Math.max(0, h) * 0.03, nod: mix(0, -0.4, pt) };
        snap = 26;
      }
      if (moving) { Object.assign(p, legs); whirl = 0; }
    }
    if (s.anim === 'dazed') {                             // knocked back, arms flying, then swaying with a hand to the head
      const T = CONFIG.player.daze, hit = 1 - ss(0.1, 0.34, t), up = ss(T - 0.25, T, t), w = (1 - up) * ss(0.12, 0.4, t), a = t * 6.5 + this.phase;
      p = { ...REST, plant: 1, lean: mix(0.1 + Math.cos(a) * 0.1 * w, -0.55, hit), side: Math.sin(a) * 0.2 * w, skew: Math.sin(a) * 0.07 * w, twist: Math.cos(a) * 0.12 * w, wide: 0.17,
        tr: mix(-0.3 - Math.sin(a) * 0.1 * w, 0.22, hit), tl: mix(-0.3 + Math.sin(a) * 0.1 * w, -0.62, hit), kr: mix(0.6, 0.35, hit), kl: mix(0.6, 0.5, hit),
        ar: mix(-2.2, -1.15, hit), er: mix(-2.2, -0.4, hit), sr: mix(0.52, 0.95, hit), al: mix(-0.15 + Math.cos(a) * 0.12 * w, -1.05, hit), el: mix(-0.35, -0.5, hit), sl: mix(0.34 + Math.sin(a) * 0.12 * w, 0.95, hit) };
      snap = t < 0.15 ? 34 : 12;
    }
    if (s.anim === 'sit') p = { ...REST, sit: 1, plant: 0, lift: -0.71, tr: -1.95, tl: -1.8, kr: 1.25, kl: 1.0, wide: 0.12, lean: 0.12 + breathe * 0.02, ar: -0.95, al: -0.95, er: -0.35, el: -0.35 };

    // ---- high five: hand goes up on the way over, then slaps through
    const F5 = s.five;
    if (F5) {
      const up = F5.clap < 0 ? ss(2, 1.1, F5.gap) : 1 - ss(0.22, 0.48, F5.clap), u = { ar: -2.5, sr: 0.42, er: -1.15, twist: F5.clap < 0 ? -0.3 : 0.2, lean: 0.06 };
      for (const q in u) p[q] = mix(p[q], u[q], up);
      snap = Math.max(snap, 16);
    }

    const c = this.cur, k = 1 - Math.exp(-snap * dt), b = this.bones;
    for (const key in p) c[key] += (p[key] - c[key]) * k;

    // ---- what the hands have to reach, seen from this person's feet: { kind, w (0..1), x (+ is left), y, z (+ is forward) }
    const twist = c.twist, B3 = s.ball, by = B3 ? B3.y - this.root.position.y : 0, tt = s.touchT ?? 9;
    let go = null;
    if (B3 && tt < 0.2 && s.touch) {
      const spike = s.touch === 'spike';
      go = { kind: s.touch, w: spike ? ss(-0.008, 0.02, tt) * (1 - ss(0.045, 0.1, tt)) : 1 - ss(0.07, 0.2, tt) };
    } else if (B3 && it && s.grounded && s.anim !== 'dive' && (it.kind === 'set' || it.kind === 'bump' || it.kind === 'low')) {
      go = { kind: it.kind === 'set' && by > 1.5 ? 'set' : 'bump', w: ss(0.2, 0.03, left) * ss(2, 1.3, Math.hypot(B3.f, B3.s)) };
    }
    if (go) Object.assign(go, { x: B3.s, y: by, z: B3.f });
    if (F5 && F5.clap >= 0) go = { kind: 'five', w: ss(-0.01, 0.045, F5.clap) * (1 - ss(0.12, 0.3, F5.clap)), x: F5.s, y: F5.y, z: F5.f };
    if (thump) go = { kind: 'five', w: thump.w, x: -0.02, y: 1.2 * H, z: thump.z };                       // fist to the chest
    // the whole body steps in so the ball is where the arms can meet it: just above the brow, in front of the waist, over the right shoulder
    const best = go && { set: [0, 0.3], bump: [0, 0.5], spike: [-0.15, 0.36] }[go.kind], step = this.step;
    let sx = 0, sz = 0;
    if (best) { sx = go.x - best[0]; sz = go.z - best[1]; const n = Math.hypot(sx, sz), q = go.w * Math.min(1, 0.85 / (n || 1)); sx *= q; sz *= q; }
    const quick = 1 - Math.exp(-(best ? 45 : 7) * dt);
    step.x += (sx - step.x) * quick; step.z += (sz - step.z) * quick;

    // ---- eyes on the ball
    let ly = 0, lp = c.nod;
    if (s.anim === 'drop') { ly = Math.sin(t * 11) * 0.3 * ss(0.15, 0.3, t) * ss(0.95, 0.7, t); lp = 0.68; }
    else if (s.anim === 'angry' && left > 0.6) { ly = clamp(s.glare || 0, -1.25, 1.25); lp = 0.02; }
    else if (s.anim === 'star') lp = c.nod;
    else if (B3 && s.anim !== 'sad') {
      const flat = Math.hypot(B3.f, B3.s);
      ly = clamp(Math.atan2(B3.s, B3.f), -1.15, 1.15) * (B3.f < -0.5 && Math.abs(B3.s) < 0.6 ? 0.3 : 1);
      lp = clamp(-Math.atan2(by - 1.6 * H, Math.max(0.5, flat)), -0.85, 0.55);
    } else if (s.calm) { ly = Math.sin(time * 0.43 + this.phase * 2) * 0.35; lp += Math.sin(time * 0.31 + this.phase) * 0.06; }
    const dazed = s.anim === 'dazed', turn = dazed ? 24 : 9;
    if (dazed) { const a = t * 6.5 + this.phase, w = ss(0.15, 0.4, t); ly = Math.sin(a) * 0.42 * w; lp = mix(-0.8, 0.12 + Math.cos(a) * 0.3, w); }      // snaps back, then rolls around
    this.look3.yaw = damp(this.look3.yaw, ly, turn, dt); this.look3.pitch = damp(this.look3.pitch, lp, turn, dt);

    const arm = (S, x, side, z, e) => {
      b[B['arm' + S]].rotation.set(x, 0, side * z); b[B['fore' + S]].rotation.set(e, 0, 0);
      b[B['half' + S]].quaternion.identity().slerp(b[B['arm' + S]].quaternion, 0.5);
    };
    arm('R', c.ar, -1, c.sr, c.er); arm('L', c.al, 1, c.sl, c.el);
    const leg = (S, side, th, kn) => { const z = side * c.wide + c.skew; b[B['thigh' + S]].rotation.set(th, 0, z); b[B['shin' + S]].rotation.x = kn; b[B['foot' + S]].rotation.set(mix(0.7, -(th + kn), Math.max(c.plant, c.sit * 0.5)), 0, -z * c.plant); };
    leg('R', -1, c.tr, c.kr); leg('L', 1, c.tl, c.kl);
    b[B.chest].rotation.set(c.lean, twist + this.look3.yaw * 0.22, c.side);
    b[B.head].rotation.set(clamp(this.look3.pitch - c.lean * 0.85 - c.tilt * 0.55, -1.1, 0.7), clamp(this.look3.yaw * 0.78 - twist * 0.8, -1.2, 1.2), -c.side * 0.7);
    this.face(s, left, mood, dt);
    // bent legs lower the hips so the feet stay on the sand
    const U = HIP - KNEE, L = KNEE - ANKLE, reach = (th, kn, z) => (U * Math.cos(th) + L * Math.cos(th + kn)) * Math.cos(z) + ANKLE;
    b[B.hips].position.set(0, mix(HIP, Math.max(reach(c.tr, c.kr, c.skew - c.wide), reach(c.tl, c.kl, c.skew + c.wide)), c.plant) + c.lift, 0);
    b[B.hips].rotation.set(c.tilt, whirl, -c.side * 0.3);
    this.sink = damp(this.sink, s.anim === 'dive' ? 0.065 : 0.032, 14, dt);                 // feet, or a whole body, settle into the sand
    this.body.position.set(step.x, -this.sink * ss(0.2, 0, this.root.position.y) * (this.soft ? 1 : 0), step.z);
    if (go && go.w > 0.001) this.reach(go, H);
  }

  // Puts the palms (or forearms) exactly on the ball, or the palm on a friend's, by working back from the hand to the
  // elbow and shoulder. If it is a touch too high, the body stretches up to it.
  reach(go, H) {
    const b = this.bones, hips = b[B.hips], chest = b[B.chest], P = this.body.position;
    hips.updateMatrix(); chest.updateMatrix();
    const up = SH[1] - ELBOW, low = ELBOW - PALM;
    const hands = go.kind === 'set' ? [['L', [0.115, -0.115, -0.115]], ['R', [-0.115, -0.115, -0.115]]]
      : go.kind === 'bump' || go.kind === 'dive' ? [['L', [0.045, -0.235, 0.0]], ['R', [-0.045, -0.235, 0.0]]]
        : go.kind === 'spike' ? [['R', [0, 0.07, -0.2]]] : [['R', [0, 0, -0.018]]];
    for (let pass = 0; pass < 2; pass++) {
      M1.multiplyMatrices(hips.matrix, chest.matrix).invert();
      let far = 0;
      for (const [S, o] of hands) {
        const side = S === 'L' ? 1 : -1, arm = b[B['arm' + S]], fore = b[B['fore' + S]];
        T1.set((go.x + o[0] - P.x) / H, (go.y + o[1] - P.y) / H, (go.z + o[2] - P.z) / H).applyMatrix4(M1).sub(arm.position);
        if (go.kind === 'bump' || go.kind === 'dive') T1.multiplyScalar(Math.max(1, (up + low) * 0.97 / T1.length()));      // straight arms: the ball sits on the forearms, hands beyond it
        const full = T1.length(); far = Math.max(far, full - (up + low) * 0.995);
        if (!pass) continue;
        const d = clamp(full, 0.14, (up + low) * 0.995), flex = Math.PI - Math.acos(clamp((up * up + low * low - d * d) / (2 * up * low), -1, 1));
        T1.normalize();
        E1.set(go.kind === 'bump' || go.kind === 'dive' ? 0 : side, go.kind === 'bump' || go.kind === 'dive' ? -1 : -0.35, 0.05).transformDirection(M1);
        E1.addScaledVector(T1, -E1.dot(T1)).normalize();
        X1.crossVectors(T1, E1);
        const uy = -up - low * Math.cos(flex), uz = low * Math.sin(flex), n = Math.hypot(uy, uz);
        M2.makeBasis(X1, T1, E1); M3.makeBasis(XA, U1.set(0, uy / n, uz / n), W1.set(0, -uz / n, uy / n)).transpose();
        Q1.setFromRotationMatrix(M2.multiply(M3));
        arm.quaternion.slerp(Q1, go.w); fore.rotation.x = mix(fore.rotation.x, -flex, go.w);
        b[B['half' + S]].quaternion.identity().slerp(arm.quaternion, 0.5);
      }
      if (!pass && far > 0 && (go.kind === 'set' || go.kind === 'spike')) P.y += Math.min(go.kind === 'spike' ? 0.3 : 0.2, far * H * 1.15) * go.w;
    }
  }

  // Small changes of expression, in head-half-heights. curl: corners of the mouth (+ smile, - frown), open: how far the
  // lower lip drops, brow: brows up or down, sad: inner ends up (+) or knitted down (-).
  face(s, left, mood, dt) {
    const l = this.look, t = s.animT, own = 0.022 + (l.smile || 0) * 0.03, m = this.mien, b = this.bones;
    let to = { curl: own, open: l.grin ? 0.03 : 0, brow: 0, sad: 0 }, speed = 7;                                      // their own resting face
    if (s.ready > 0.5) to = { curl: own * 0.45, open: 0, brow: -0.012, sad: -0.05 };                                  // watching the play
    if (left < 0.7 || !s.grounded || s.holding) to = { curl: 0.004, open: 0, brow: -0.022, sad: -0.1 };               // concentrating on a touch
    if (s.call < 0.5) to = { curl: 0.015, open: 0.075, brow: 0.015, sad: 0 };                                         // "Mine!"
    if ((s.anim === 'spike' || s.anim === 'dive') && t < 0.45) to = { curl: 0.012, open: 0.045, brow: -0.026, sad: -0.13 };   // effort
    if (s.anim === 'whiff' && t < 0.7) to = { curl: -0.012, open: 0.04, brow: 0.03, sad: 0.1 };                       // oops
    if (s.anim === 'cheer') { to = mood % 5 === 2 || mood % 5 === 4 ? { curl: 0.062, open: 0.045, brow: 0.016, sad: 0 } : { curl: 0.058, open: 0.1, brow: 0.028, sad: 0 }; speed = 9; }
    if (s.anim === 'sad') { to = { curl: -0.036, open: 0, brow: mood % 4 === 3 ? -0.02 : 0.008, sad: mood % 4 === 3 ? -0.12 : 0.16 }; speed = 5; }
    if (s.anim === 'drop') { to = { curl: -0.044, open: 0, brow: 0.012, sad: 0.24 }; speed = 11; }
    if (s.anim === 'angry' && left > 0.5) { to = { curl: -0.032, open: t < 0.75 ? 0.05 + 0.04 * Math.sin(t * 20) : 0, brow: -0.042, sad: -0.32 }; speed = 18; }
    if (s.anim === 'star') { to = { curl: 0.06, open: 0.11, brow: s.star === 1 ? -0.01 : 0.03, sad: s.star === 1 ? -0.1 : 0 }; speed = 14; }
    if (s.anim === 'dazed') { to = t < 0.3 ? { curl: -0.02, open: 0.11, brow: 0.04, sad: 0.05 } : { curl: -0.03, open: 0.05, brow: 0.02, sad: 0.24 }; speed = 20; }
    for (const k in to) m[k] = damp(m[k], to[k], speed, dt);
    const h = this.home, up = m.curl * 0.62, mid = -m.curl * 0.38;                                                    // a smile lifts the corners and dips the middle
    b[B.mouthL].position.y = h[0] + up * HS; b[B.mouthR].position.y = h[1] + up * HS;
    b[B.lip].position.y = h[2] + (mid * 1.6 - m.open) * HS;
    b[B.browL].position.y = h[3] + m.brow * HS; b[B.browR].position.y = h[4] + m.brow * HS;
    b[B.browL].rotation.z = -m.sad; b[B.browR].rotation.z = m.sad;
  }
}
