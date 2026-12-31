// Who takes the ball, where everyone stands, and what the computer players do with it.
import { CONFIG as C } from '../config.js';
import { DT, predict } from './ball.js';

const P = C.player, S = C.shot;
const RISE = P.jumpV / P.g;                 // time from take-off to the top of a jump
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hyp = Math.hypot;

// Home spots as fractions of the half court: [across (right is +), depth from the net].
// Slot 0 serves; when a team wins the serve back everyone moves down one slot.
const FORMATION = {
  2: [[-0.45, 0.58], [0.45, 0.58]],
  3: [[0.5, 0.7], [0, 0.26], [-0.5, 0.7]],
  4: [[0, 0.82], [0.6, 0.5], [0, 0.22], [-0.6, 0.5]],
  5: [[0.5, 0.78], [0.55, 0.28], [-0.55, 0.28], [-0.5, 0.78], [0, 0.6]],
  6: [[0.6, 0.76], [0.64, 0.27], [0, 0.22], [-0.64, 0.27], [-0.6, 0.76], [0, 0.82]],
};

export function basePos(m, p) {
  const [x, z] = FORMATION[m.size][p.slot];
  return { x: p.side * x * m.court.w, z: p.side * z * m.court.l };
}

const isFront = (m, p) => FORMATION[m.size][p.slot][1] < 0.45;

// ------------------------------------------------------------------ planning the next touch

// First moment this player could play the ball this way, or null.
function findContact(m, p, kind, path) {
  const side = p.side;
  const h = kind === 'attack' ? S.spikeY : kind === 'set' ? S.setY : kind === 'low' ? 0.5 : 0.95;
  for (let i = 0; i < path.length; i++) {
    const s = path[i];
    if (s.vy > 0 || s.y > h || s.z * side < 0.15) continue;
    if (kind === 'attack' && (s.y < h - 0.35 || Math.abs(s.z) > 4.2 || Math.abs(s.x) > m.court.w + 0.9)) return null;
    if (s.y < 0.25) return null;
    return { kind, x: s.x, y: s.y, z: s.z, t: m.time + (i + 1) * DT + m.ball.stick };
  }
  return null;
}

const runTime = (p, c, react) =>
  react + Math.max(0, hyp(c.x - p.x, c.z - p.z) - 0.5) / p.run;

// Called after every touch. Decides who should play the ball next, how, and when.
export function planTouch(m, { noAttack = false, not = null } = {}) {
  m.plan = null;
  m.blockers = [];
  const pred = predict(m.ball, m.court);
  m.flight = pred;
  if (pred.fault) return;
  const team = m.teams[pred.z > 0 ? 0 : 1];
  const own = m.lastTeam === team.i;
  if (own && (m.lastKind === 'serve' || m.touches >= 3)) return;
  const nth = own ? m.touches + 1 : 1;

  let best = null; const could = [];
  for (const p of team.players) {
    if (p === not || (p === m.lastPlayer && m.lastKind !== 'block')) continue;
    const react = p.human ? 0.15 : own ? p.skill.react * 0.4 : p.skill.react;
    const kinds = nth === 1 ? ['bump', 'low'] : nth === 2 ? ['set', 'bump', 'low']
      : noAttack ? ['set', 'bump', 'low'] : ['attack', 'set', 'bump', 'low'];
    let pick = null;
    for (const k of kinds) {
      const c = findContact(m, p, k, pred.path);
      if (!c) continue;
      const need = runTime(p, c, react) + (k === 'attack' ? RISE * 0.6 : 0);
      const slack = c.t - m.time - need;
      if (!pick || (pick.slack < 0 && slack > pick.slack)) pick = { ...c, slack };
      if (pick.slack >= 0) break;
    }
    if (!pick) continue;
    // Plenty of time is as good as lots of time; after that, the closest player goes.
    let score = Math.min(pick.slack, 0.25) - 0.1 * hyp(pick.x - p.x, pick.z - p.z);
    if (p.human && nth === 1) score += C.human.receiveBias;
    if (nth === 2 && m.size > 2 && isFront(m, p)) score += 0.2;
    if (nth === 3 && p === m.setFor) score += 2;
    const one = { ...pick, score, player: p, dist: hyp(pick.x - p.x, pick.z - p.z) };
    could.push(one);
    if (!best || score > best.score) best = one;
  }
  if (!best) return;
  // Never yours when a teammate who can get there is clearly nearer, unless it was set for you.
  if (best.player.human && !(nth === 3 && m.setFor === best.player)) {
    const near = could.filter((o) => !o.player.human && o.slack >= 0 && o.dist < best.dist - C.human.nearer).sort((a, b) => a.dist - b.dist)[0];
    if (near) best = near;
  }
  // A teammate just missed it and it is about to land out of your reach: nobody's ball, not suddenly yours.
  if (not && best.player.human && best.t - m.time < 0.3 && best.dist > P.reachGround + 0.3) return;

  const { w, l } = m.court;
  const out = Math.max(Math.abs(pred.x) - w, Math.abs(pred.z) - l);
  best.leave = !own && out > 0.15 + (best.player.human ? 0 : Math.abs(m.gauss()) * best.player.skill.judge);
  best.team = team;
  best.nth = nth;
  best.start = m.time + (own ? best.player.skill.react * 0.4 : best.player.skill.react);
  m.plan = best;

  if (best.kind === 'attack') {
    const other = m.teams[1 - team.i];
    const want = m.size <= 2 ? 1 : m.size <= 4 ? 1 : 2;
    const humanUp = other.players.some((q) => q.human && Math.abs(q.z) < 2.6);
    const list = other.players
      .filter((q) => !q.human && (m.size === 2 || isFront(m, q)))
      .sort((a, b) => Math.abs(a.x - best.x) - Math.abs(b.x - best.x));
    for (const q of list) {
      if (m.blockers.length + (humanUp ? 1 : 0) >= want) break;
      if (m.rng() < q.skill.block) {
        m.blockers.push({
          player: q, jumpAt: best.t - RISE + 0.1 + m.gauss() * 0.07 * (1.6 - q.skill.dig),
          x: best.x * 0.94 + (m.blockers.length ? (best.x > 0 ? -0.75 : 0.75) : 0),
        });
      }
    }
  }
}

// ------------------------------------------------------------------ choosing shots

// Picks who gets the set and where along the net it goes.
export function chooseSet(m, p, aim) {
  const w = m.court.w, side = p.side;
  // A computer setter shares the ball: mostly you, but never every time, and never a long wait either.
  const H = C.human, you = m.size > 2 && !p.human ? p.team.players.find((q) => q.human) : null;
  const toYou = you && !you.dive && (m.setRun <= -H.setRunOthers || (m.setRun < H.setRunYou && m.rng() < H.setShare));
  let best = null;
  for (const q of p.team.players) {
    if (q === p || (you && (q === you) !== toYou)) continue;
    let x = clamp(q.x, -w * 0.72, w * 0.72);
    if (m.size > 2) x = clamp(basePos(m, q).x, -w * 0.72, w * 0.72);
    let score = m.rng() + (isFront(m, q) ? 0.8 : 0) - 0.16 * hyp(q.x - x, q.z - side * S.attackZ);
    if (aim) score -= Math.abs(aim.x - x) * 0.6;          // you steer your sets with your aim
    if (!best || score > best.score) best = { score, player: q, x };
  }
  if (you) m.setRun = toYou ? Math.max(0, m.setRun) + 1 : Math.min(0, m.setRun) - 1;
  // Setters aim a step off the net. Poor control sends more of them too tight (easy to block) or too deep (a weak spike).
  const loose = 1 - S.setOffControl * p.edge.control, miss = m.gauss() * S.setOff * loose;
  const off = Math.max(0.75, S.attackZ + miss);
  return { player: best.player, x: best.x + (m.rng() * 2 - 1) * S.setWide * loose, z: side * off };
}

// Looks at a few spots on the other court and picks the one furthest from any defender.
export function chooseShot(m, p, soft = false) {
  const { w, l } = m.court;
  const others = m.teams[1 - p.team.i].players;
  let best = null;
  for (let i = 0; i < p.skill.options; i++) {
    const x = (m.rng() * 2 - 1) * (w - 0.7);
    const z = -p.side * (soft ? l * 0.3 + m.rng() * l * 0.55 : 2.6 + m.rng() * (l - 3.3));
    let gap = 9;
    for (const q of others) gap = Math.min(gap, hyp(q.x - x, q.z - z));
    if (!soft) {                                          // go around the block
      const cross = m.ball.x + (x - m.ball.x) * (Math.abs(m.ball.z) / (Math.abs(m.ball.z) + Math.abs(z)));
      for (const b of m.blockers) if (Math.abs(b.player.x - cross) < 0.7) gap -= 2;
    }
    if (!best || gap > best.gap) best = { x, z, gap };
  }
  return best;
}

// ------------------------------------------------------------------ one computer player, one step

export function aiTick(m, p) {
  if (p.dive) { m.diveTouch(p); return; }
  if (p.five) { m.fiveMove(p); return; }
  if (m.phase === 'over') { m.steer(p, 0, 0); return; }
  if (m.server === p && (m.phase === 'ready' || m.phase === 'serve')) {
    const s = m.serveSpot(p);
    m.moveTo(p, s.x, s.z, 5.5);
    m.face(p, 0, -p.side);
    return;
  }
  if (m.phase === 'point') return betweenPoints(m, p);
  const pl = m.plan;
  if (m.phase === 'rally' && pl && pl.player === p && !pl.leave) {
    if (m.time >= pl.start) return playBall(m, p, pl);
    m.steer(p, 0, 0);
    return;
  }
  const block = m.blockers.find((b) => b.player === p);
  if (block) return doBlock(m, p, block);
  holdPosition(m, p, pl);
}

function playBall(m, p, pl) {
  const left = pl.t - m.time;
  const attack = pl.kind === 'attack';
  const b = m.ball;
  // how rushed they are: the share of the time left that the run takes. Fast runners get set; slow ones hit on the move.
  if (pl.rush === undefined) pl.rush = clamp(hyp(pl.x - p.x, pl.z - p.z) / p.run / Math.max(0.1, left), 0, 1.3);
  let tx = pl.x, tz = pl.z + p.side * (attack ? 0.4 : pl.kind === 'set' ? 0.33 : 0.46);
  let pace = p.skill.speed;
  if (attack && p.grounded && left > RISE + 0.46) tz += p.side * 2.1;      // hang back, then take a run-up
  else if (!attack) {                                                      // arrive in rhythm instead of sprinting and freezing
    const far = hyp(tx - p.x, tz - p.z);
    pace = clamp(far / Math.max(0.05, left - 0.42), 1.9, p.skill.speed);
  }
  const d = m.moveTo(p, tx, tz, pace * (attack && !p.grounded ? 0.6 : 1));
  if (d > 1.2) m.face(p, tx - p.x, tz - p.z); else m.face(p, (attack ? -pl.x * 0.2 : b.x) - p.x, -p.side * 3);

  if (attack) {
    if (p.grounded && left <= RISE) {
      if (d < 1.4) m.jump(p); else return planTouch(m, { noAttack: true });
    }
    if (left <= 0) {
      const reach = hyp(b.x - p.x, b.y - (p.y + P.hand), b.z - (p.z - p.side * 0.25));
      if (!p.grounded && reach < 1.25 && m.canTouch(p)) {
        const tip = m.rng() < 0.13;
        m.contact(p, tip ? 'tip' : 'spike', p.skill.q, null, p.skill);
      } else planTouch(m, { noAttack: true });
    }
    return;
  }

  const gap = hyp(pl.x - p.x, pl.z - p.z);
  if (left < 0.3 && left > 0.03 && gap > P.reachGround + left * p.skill.speed && gap < P.reachGround + 2.2) {
    m.dive(p, pl.x - p.x, pl.z - p.z);
    return;
  }
  if (left > 0) return;
  if (hyp(b.x - p.x, b.z - p.z) <= P.reachGround && m.canTouch(p) && b.y < 2.4) {
    const speed = hyp(b.vx, b.vy, b.vz), k = p.skill;
    if (pl.nth === 1 && m.rng() < missChance(m, speed, k) * (0.2 + 1.5 * pl.rush)) {   // too hot to handle
      m.setAnim(p, 'whiff');
      planTouch(m, { not: p });
      return;
    }
    const q = (pl.nth === 1 ? k.dig : k.q) + m.gauss() * 0.13 + 0.12 - 0.24 * pl.rush - Math.max(0, speed - 9) * 0.035;
    m.contact(p, 'play', q, null);
  } else planTouch(m, { not: gap < 3 ? null : p });
}

// Winners come together, losers walk it off.
function betweenPoints(m, p) {
  const t = m.phaseT, team = p.team.players;
  if (p.team.i === m.serving) {
    let cx = 0, cz = 0;
    for (const q of team) { cx += q.x / team.length; cz += q.z / team.length; }
    const a = (p.id * 2 * Math.PI) / team.length, r = 0.45 + team.length * 0.09;
    if (t > 0.3 && t < 1.6) m.moveTo(p, cx + Math.cos(a) * r, cz + Math.sin(a) * r, 3); else m.steer(p, 0, 0);
    if (t > 0.3) m.face(p, cx - p.x, cz - p.z);
  } else if (t > 0.7) {
    const b = basePos(m, p);
    m.moveTo(p, b.x, b.z, 1.5);
    m.face(p, b.x - p.x, b.z - p.z - p.side * 1.5);
  } else m.steer(p, 0, 0);
}

function doBlock(m, p, block) {
  if (p.grounded && m.time < block.jumpAt + 0.4) m.moveTo(p, block.x, p.side * 0.5, p.skill.speed);
  else m.steer(p, 0, 0);
  m.face(p, 0, -p.side);
  if (p.grounded && m.time >= block.jumpAt && m.time < block.jumpAt + 0.25 && Math.abs(p.z) < 1.1) {
    m.jump(p);
    block.jumpAt = -1;
  }
  p.blocking = !p.grounded;
}

function holdPosition(m, p, pl) {
  const base = basePos(m, p);
  let { x, z } = base;
  const { w } = m.court;
  let speed = p.skill.speed * 0.85;
  if (m.phase === 'rally' && m.time > 0 && pl) {
    if (pl.team === p.team) {
      if (pl.nth === 1) {
        // nearest free player drifts to the setting spot
        const free = p.team.players.filter((q) => q !== pl.player && !q.human);
        const near = free.sort((a, b) => Math.abs(basePos(m, a).z) - Math.abs(basePos(m, b).z) || a.id - b.id)[0];
        if (near === p) { x = p.side * 0.4; z = p.side * 2; }
      } else if (pl.nth === 2 && (isFront(m, p) || m.size <= 3)) {
        z = p.side * 3.1;                                 // get ready to attack
        x = clamp(base.x, -w * 0.72, w * 0.72);
      } else if (pl.nth === 3) {
        x = base.x * 0.7 + pl.x * 0.3;                    // cover the hitter
        z = base.z * 0.85;
      }
    } else {
      x = base.x + clamp(m.ball.x, -w, w) * 0.22;         // shift with the ball, and creep forward for short ones
      z = base.z + p.side * clamp((Math.abs(m.ball.z) - 3) * 0.12, -0.35, 0.5);
      if (pl.kind === 'attack' && m.size === 2 && m.blockers.length) { x = -pl.x * 0.2; z = p.side * m.court.l * 0.62; }
    }
  } else if (m.phase === 'ready') speed = 4.5;
  if (m.phase === 'rally' && pl && pl.team === p.team) {     // leave room for whoever is playing the ball
    const dx = x - pl.x, dz = z - (pl.z + p.side * 0.5), near = hyp(dx, dz), room = m.size > 4 ? 1.7 : 2;
    if (near < room) {
      const sx = Math.sign(dx || base.x || p.side) * (room - near);
      x += Math.abs(x + sx) < w ? sx : -sx * 2;
      z += p.side * (room - near) * 0.6;
    }
  }
  const d = m.moveTo(p, x, z, speed);
  if (d > 1.5) m.face(p, x - p.x, z - p.z);
  else m.face(p, (m.ball.x - p.x) * 0.5, -p.side * 4);
}

// Chance a defender misplays a hard ball. Bigger teams cover more sand, so each dig gets harder.
function missChance(m, speed, k) {
  const served = m.lastKind === 'serve' ? 0.2 : 1;
  const block = m.lastKind === 'block' ? 0.6 : 1;
  return clamp(((speed - 6.5) / 9) * k.whiff * served * block * (1 + (m.size - 2) * 0.13), 0, 0.85);
}

// If you clearly can't get to your ball any more, a teammate has a go.
export function coverForHuman(m) {
  const pl = m.plan, p = pl && pl.player;
  if (!p || !p.human || pl.leave || p.dive || !p.grounded || p.swing) return;
  const left = pl.t - m.time;
  const need = Math.max(0, hyp(pl.x - p.x, pl.z - p.z) - P.reachGround - 0.4) / p.run;
  if (left > 0.12 && need > left) planTouch(m, { not: p });
}
