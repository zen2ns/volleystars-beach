// Plays as "you" using only the buttons a person has. Used by the tests and by ?bot=1.
import { CONFIG as C } from '../config.js';
import { emptyInput } from './match.js';
import { basePos, chooseShot } from './ai.js';

export function botInput(m, st) {
  const p = m.human, i = emptyInput(), b = m.ball;
  if (!p) return i;
  if (!st.aim || st.rally !== m.stats.rallies || st.t !== m.rallyTouches) {
    st.aim = chooseShot(m, p); st.rally = m.stats.rallies; st.t = m.rallyTouches;
    st.off = m.gauss() * 0.06;
  }
  const full = m.viewAngle(1), from = Math.max(0, b.z * p.side);
  i.turn = Math.max(-1, Math.min(1, Math.atan2(st.aim.x - b.x, from + Math.abs(st.aim.z)) / full));
  const short = Math.abs(st.aim.z) < m.court.l * 0.42 ? 1 : 0;
  const c = m.cue();
  const go = (x, z) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > 0.12) { i.mx = dx / d; i.mz = dz / d; } };
  if (m.phase === 'serve' && m.server === p) {
    if (!m.charging) i.hit = i.hitHeld = m.phaseT > 0.5 && !m.pendingServe;
    else { i.hitHeld = m.meter < 0.78 + st.off; i.mz = short; }
    return i;
  }
  if (c && c.kind === 'five') i.hit = m.phaseT > 0.6;
  if (m.phase !== 'rally') return i;
  if (c && c.kind !== 'leave' && c.kind !== 'block' && c.kind !== 'blockNow') {
    const pl = m.plan;
    if (pl.kind === 'attack') {
      go(c.x, c.z + (c.left > 0.75 ? 1.6 : 0.4));
      if (!p.grounded && c.left < 0.2) i.mz = short;
      if (p.grounded && c.left < C.player.jumpV / C.player.g) i.jump = true;
      if (!p.grounded && c.left < 0.06 + st.off) i.hit = true;
    } else {
      go(c.x, c.z + 0.25);
      if (c.left < 0.1 + st.off) i.hit = true;
      if (c.left < 0.25 && Math.hypot(c.x - p.x, c.z - p.z) > 1.8) i.dive = true;
    }
  } else if (c && c.kind === 'blockNow') { go(c.x, 0.5); if (c.left < 0.3) i.jump = true; }
  else if (c && c.kind === 'block') go(c.x, 0.5);
  else { const h = basePos(m, p); go(h.x, h.z); }
  return i;
}
