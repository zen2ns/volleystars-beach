// Ball flight, the net, and the maths for aiming a hit. No 3D library in here.
import { CONFIG as C } from '../config.js';

export const DT = 1 / 60;
const { r: R, g: G } = C.ball;
const { netTop, netBottom, antenna } = C.court;

// Moves the ball one step. Returns null or what it ran into:
// 'tape' | 'net' | 'under' (below the net) | 'wide' (outside the antenna) | 'cross' | 'floor'
export function stepBall(b, court) {
  const pz = b.z, px = b.x, py = b.y, g = G * (b.dip || 1);          // dip: topspin, pulls a boosted spike down faster
  b.x += b.vx * DT;
  b.y += b.vy * DT - 0.5 * g * DT * DT;
  b.z += b.vz * DT;
  b.vy -= g * DT;
  let hit = null;
  if (pz !== 0 && pz * b.z <= 0) {
    const f = pz / (pz - b.z);
    const x = px + (b.x - px) * f, y = py + (b.y - py) * f;
    if (Math.abs(x) > court.w + antenna) hit = 'wide';
    else if (y >= netTop + R * 0.6) hit = 'cross';
    else if (y > netTop - R * 0.35) {        // clips the tape and dribbles over
      b.vz *= 0.4; b.vx *= 0.6;
      b.vy = 1.6 + Math.abs(b.vy) * 0.15;
      b.y = netTop + R * 0.6;
      hit = 'tape'; b.dip = 1;
    } else if (y > netBottom - R) {          // caught by the net, drops down
      b.x = x; b.y = y; b.z = Math.sign(pz) * (R + 0.02);
      b.vz *= -0.14; b.vx *= 0.35; b.vy = Math.min(b.vy, 0) * 0.4;
      hit = 'net'; b.dip = 1;
    } else hit = 'under';
    if (b.z === 0) b.z = -Math.sign(pz) * 1e-4;
  }
  if (b.y <= R) { b.y = R; return 'floor'; }
  return hit;
}

// Plays the flight forward with the very same step, so a prediction is always exact.
export function predict(ball, court) {
  const b = { x: ball.x, y: ball.y, z: ball.z, vx: ball.vx, vy: ball.vy, vz: ball.vz, dip: ball.dip };
  const path = [];
  let fault = null;
  for (let i = 0; i < 480; i++) {
    const hit = stepBall(b, court);
    path.push({ x: b.x, y: b.y, z: b.z, vy: b.vy });
    if (hit === 'under' || hit === 'wide') { fault = hit; break; }
    if (hit === 'floor') break;
  }
  const end = path[path.length - 1];
  return { path, fault, x: end.x, z: end.z, t: path.length * DT };
}

const heightAtNet = (f, v) => {
  const t = -f.z / v.vz;
  return f.y + v.vy * t - 0.5 * G * t * t;
};

// High, soft arc that peaks at `apex`; raised until it clears the net when it has to cross.
export function arc(from, to, apex, clear = 0.3) {
  for (let a = Math.max(apex, from.y + 0.25, to.y + 0.25); ; a += 0.25) {
    const vy = Math.sqrt(2 * G * (a - from.y));
    const t = vy / G + Math.sqrt((2 * (a - to.y)) / G);
    const v = { vx: (to.x - from.x) / t, vy, vz: (to.z - from.z) / t };
    if (from.z * to.z >= 0 || a > 14 || heightAtNet(from, v) >= netTop + R + clear) return v;
  }
}

// The same flight, `k` times as fast: same path, same landing spot.
export function hurry(b, k) { b.vx *= k; b.vy *= k; b.vz *= k; b.dip = k * k; }

// Driven ball that arrives after about `time`; slowed until it clears the net by `clear`.
export function drive(from, to, time, clear) {
  for (let t = time; ; t *= 1.04) {
    const v = {
      vx: (to.x - from.x) / t,
      vy: (to.y - from.y + 0.5 * G * t * t) / t,
      vz: (to.z - from.z) / t,
    };
    if (t > 2.5 || heightAtNet(from, v) >= netTop + R + clear) return v;
  }
}
