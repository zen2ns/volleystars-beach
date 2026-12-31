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

// A ball coming at a computer player is played as it arrives, not chased once it has gone past. Soft spikes give them
// time to take a step and use their hands, so those count from further away and higher up.
function findClose(m, p, path) {
  const soft = isSoft(m);
  let best = null, bestD = soft ? P.closeSoft : P.closeBall;
  for (let i = Math.ceil((p.skill.react + p.dazed + m.settle(p)) / DT); i < path.length; i++) {
    const s = path[i], q = path[i - 1];
    if (!q || s.vy > 0 || s.y > (soft ? 2.2 : 1.95) || s.y < 0.35 || s.z * p.side < 0.15) continue;
    if (!soft && hyp(s.x - q.x, s.z - q.z) / DT < 4.5) continue;                    // slow ones can drop into the usual spot
    const d = hyp(s.x - p.x, s.z - p.z);
    if (d < bestD) { bestD = d; best = { kind: 'bump', close: true, soft, x: s.x, y: s.y, z: s.z, t: m.time + (i + 1) * DT + m.ball.stick }; }
  }
  return best;
}

const isSoft = (m) => (m.lastKind === 'spike' || m.lastKind === 'tip') && hyp(m.ball.vx, m.ball.vy, m.ball.vz) < P.softBall;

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

  const stuffed = m.lastKind === 'block' && !own ? P.stuffed.react : 0;
  let best = null; const could = [];
  for (const p of team.players) {
    if (p === not || (p === m.lastPlayer && m.lastKind !== 'block')) continue;
    const react = (p.human ? 0.15 : own ? p.skill.react * 0.4 + m.shock : p.skill.react) + p.dazed + (m.struck !== null && !p.human ? P.surprise : 0) + (p.human ? 0 : stuffed) + Math.max(m.settle(p), p === m.lastPlayer ? P.blockGap : 0);
    const kinds = nth === 1 ? ['bump', 'low'] : nth === 2 ? ['set', 'bump', 'low']
      : noAttack || m.lastKind !== 'set' ? ['set', 'bump', 'low'] : ['attack', 'set', 'bump', 'low'];
    let pick = null;
    for (const k of kinds) {
      const c = (k === 'bump' && nth === 1 && !p.human && findClose(m, p, pred.path)) || findContact(m, p, k, pred.path);
      if (!c) continue;
      const need = runTime(p, c, react) + (k === 'attack' ? RISE * 0.6 : 0);
      const slack = c.t - m.time - need;
      if (!pick || (pick.slack < 0 && slack > pick.slack)) pick = { ...c, slack };
      if (pick.slack >= 0) break;
    }
    if (!pick) continue;
    // Plenty of time is as good as lots of time; after that, the closest player goes.
    let score = Math.min(pick.slack, 0.25) - 0.1 * hyp(pick.x - p.x, pick.z - p.z);
    if (pick.close && pick.soft && pick.slack >= 0) score += 0.4;      // it is coming at them: nobody else runs across for it
    if (p.human && nth === 1) score += C.human.receiveBias;
    if (nth === 2 && m.size > 2 && isFront(m, p)) score += 0.2;
    if (nth === 2 && p === m.passFor && pick.slack >= 0) score += S.lean.mine;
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
  best.leave = !own && m.struck === null && out > 0.15 + (best.player.human ? 0 : Math.abs(m.gauss()) * best.player.skill.judge);
  best.team = team;
  best.nth = nth;
  best.start = m.time + (own ? best.player.skill.react * 0.4 + m.shock : best.player.skill.react) + (m.struck !== null ? P.surprise : 0) + stuffed + m.settle(best.player);
  if (nth === 1) best.setter = chooseSetter(m, best.player);
  m.plan = best;

  if (best.kind === 'attack') {
    const other = m.teams[1 - team.i];
    const want = m.size <= 2 ? 1 : m.size <= 4 ? 1 : 2;
    const humanUp = other.players.some((q) => q.human && Math.abs(q.z) < 2.6);
    const list = other.players
      .filter((q) => !q.human && !q.dazed && (m.size === 2 || isFront(m, q)))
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
// Who a pass should go to: somebody at the front, more often one with good control.
export function chooseSetter(m, passer) {
  const free = passer.team.players.filter((q) => q !== passer && !q.dazed), front = free.filter((q) => isFront(m, q));
  const from = front.length > 1 || (front.length && m.size > 4) ? front : free.filter((q) => !q.human || isFront(m, q));
  let best = null, top = -9;
  for (const q of from) {
    const score = m.rng() + S.lean.control * q.edge.control + (isFront(m, q) ? 0.5 : 0);
    if (score > top) { top = score; best = q; }
  }
  return best;
}

export function chooseSet(m, p, aim) {
  const w = m.court.w, side = p.side;
  // A computer setter shares the ball: mostly you, but never every time, and never a long wait either.
  const H = C.human, you = m.size > 2 && !p.human ? p.team.players.find((q) => q.human) : null;
  const others = p.team.players.filter((q) => q !== p && q !== you);
  const share = you ? clamp(H.setShare + S.lean.you * (you.edge.strength - others.reduce((a, q) => a + q.edge.strength, 0) / Math.max(1, others.length)), 0.4, 0.8) : 0;
  const toYou = you && !you.dive && (m.setRun <= -H.setRunOthers || (m.setRun < H.setRunYou && m.rng() < share));
  let best = null;
  for (const q of p.team.players) {
    if (q === p || (you && (q === you) !== toYou)) continue;
    let x = clamp(q.x, -w * 0.72, w * 0.72);
    if (m.size > 2) x = clamp(basePos(m, q).x, -w * 0.72, w * 0.72);
    let score = m.rng() + S.lean.strength * q.edge.strength + (isFront(m, q) ? 0.8 : 0) - 0.16 * hyp(q.x - x, q.z - side * S.attackZ);
    if (q.dazed) score -= 2;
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
  if (p.fumble && m.phase === 'rally') { m.steer(p, 0, 0); return; }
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
  if (pl.rush === undefined) pl.away = clamp((hyp(pl.x - p.x, pl.z - p.z) - P.easyReach) / 1.6, 0, 1);      // 0: right on top of them, 1: a proper run
  if (pl.rush === undefined) pl.rush = clamp(Math.max(0, hyp(pl.x - p.x, pl.z - p.z) - P.easyReach) / p.run / Math.max(0.1, left), 0, 1.3);
  let tx = pl.x, tz = pl.z + p.side * (attack ? 0.4 : pl.kind === 'set' ? 0.33 : 0.46);
  let pace = p.skill.speed;
  if (attack && p.grounded && left > RISE + 0.46) tz += p.side * 2.1;      // hang back, then take a run-up
  else if (!attack) {                                                      // arrive in rhythm instead of sprinting and freezing
    const far = hyp(tx - p.x, tz - p.z);
    pace = clamp(far / Math.max(0.05, left - 0.42), 1.9, p.skill.speed);
    if (pl.nth > 1 && far > 1.5) pace = p.skill.speed;                      // a bad pass: sprint for it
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
  // Can't get there on foot, or only just: throw yourself at it, late enough to arrive with the ball. Perception decides how far away
  // a ball they still go for, how often they try, and (in match.js) how fast and how well they get it.
  const e = p.reflex, far = gap - P.reachGround, flight = Math.max(0.1, (gap - 1.1) / (P.diveSpeed * (1 + C.stats.dive * e)));
  const stretch = pl.nth === 1 && pl.rush > P.diveRush && gap > 0.9 && hyp(b.vx, b.vy, b.vz) > 8;
  if (left > 0.03 && (stretch || far > left * p.skill.speed) && far < P.diveRange * (1 + C.stats.diveRange * e) && left <= flight + 0.04) {
    if (pl.brave === undefined) pl.brave = pl.nth > 1 || m.rng() < P.diveTry * (1 + 0.4 * e);
    if (pl.brave) { m.dive(p, pl.x - p.x, pl.z - p.z); return; }
  }
  if (left > 0) return;
  if (hyp(b.x - p.x, b.z - p.z) <= P.reachGround && m.canTouch(p) && b.y < 2.4) {
    const speed = hyp(b.vx, b.vy, b.vz), k = p.skill;
    if (pl.nth === 1 && m.rng() < fumbleChance(m, speed, k, pl)) {   // too hot to handle
      m.setAnim(p, 'whiff'); m.dropper = p;
      if (m.headedFor(p)) m.slipThrough(p); else planTouch(m, { not: p });
      return;
    }
    const q = k.q + m.gauss() * 0.13 + 0.12 - 0.24 * pl.rush - Math.max(0, speed - 9) * 0.035;
    m.contact(p, 'play', q, null, null, { run: Math.min(1, pl.rush), away: pl.away, reach: pl.kind });
  } else planTouch(m, { not: gap < 3 ? null : p });
}

// Winners come together, losers walk it off.
function betweenPoints(m, p) {
  if (p.feeling && p.feeling.name === 'star') { m.steer(p, 0, 0); return; }      // their moment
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

// Is this the teammate who backs you up on a ball that is far from you?
function backs(m, p, pl) {
  const you = pl.player;
  if (!you.human || pl.leave || pl.kind === 'attack' || you.team !== p.team || hyp(pl.x - you.x, pl.z - you.z) < P.backup) return false;
  const free = p.team.players.filter((q) => !q.human && !q.dazed && !q.dive && q !== m.lastPlayer);
  return free.length > 0 && free.reduce((a, q) => (hyp(q.x - pl.x, q.z - pl.z) < hyp(a.x - pl.x, a.z - pl.z) ? q : a)) === p;
}

function holdPosition(m, p, pl) {
  const base = basePos(m, p);
  let { x, z } = base;
  const { w } = m.court;
  let speed = p.skill.speed * 0.85;
  if (m.phase === 'rally' && m.time > 0 && pl) {
    if (pl.team === p.team) {
      if (pl.nth === 1) {
        // whoever the pass is meant for drifts to their setting spot
        const free = p.team.players.filter((q) => q !== pl.player && !q.human);
        const near = free.sort((a, b) => Math.abs(basePos(m, a).z) - Math.abs(basePos(m, b).z) || a.id - b.id)[0];
        const to = pl.setter && !pl.setter.human ? pl.setter : near;
        if (to === p) { x = m.passX(p); z = p.side * 2; }
      } else if (pl.nth === 2 && pl.kind !== 'set') {
        x = base.x * 0.55 + pl.x * 0.45;                  // a scramble: come closer, the next one could go anywhere
        z = p.side * clamp((base.z * 0.5 + pl.z * 0.5) * p.side, 2.4, m.court.l);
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
  if (m.phase === 'rally' && pl && backs(m, p, pl)) {        // your ball, but you are a long way off: come and be ready to save it
    const dx = p.x - pl.x, dz = p.z - pl.z, d = hyp(dx, dz) || 1, near = Math.min(d, 1.1);
    m.moveTo(p, pl.x + (dx / d) * near, pl.z + (dz / d) * near, p.skill.speed);
    m.face(p, pl.x - p.x, pl.z - p.z);
    return;
  }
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
// The same with the run counted in: hardly ever right on top of them (least of all a soft ball), often at full stretch.
function fumbleChance(m, speed, k, pl) {
  const spiked = m.lastKind === 'spike' ? P.openSand * k.whiff * pl.away * Math.min(1, pl.rush) : 0;
  const floaty = ['spike', 'tip', 'serve', 'block'].includes(m.lastKind) ? 1 : P.floaty;
  const blocked = m.lastKind === 'block' ? (m.lastTeam === pl.team.i ? P.stuffed.touched : P.stuffed.drop) * k.hold : 0;
  const landing = P.fromBlock.drop * m.unsteady(pl.player) * clamp((speed - 5) / 6, 0, 1);
  return landing + blocked + floaty * clamp(missChance(m, speed, k) * (0.07 + 0.2 * pl.away + 1.8 * pl.rush * pl.away) + spiked, 0, 0.92) * (pl.close && pl.soft ? P.softMiss : 1) + (pl.close && pl.soft ? P.softSlip : 0);
}

export function missChance(m, speed, k) {
  const served = m.lastKind === 'serve' ? 0.2 : 1;
  const block = m.lastKind === 'block' ? 0.6 : 1;
  return clamp(((speed - 6.5) / 9) * k.whiff * served * block * (1 + (m.size - 2) * 0.13), 0, 0.85);
}

// If you clearly can't get to your ball any more, a teammate has a go.
export function coverForHuman(m) {
  const pl = m.plan, p = pl && pl.player;
  if (!p || !p.human || pl.leave || p.dive || !p.grounded || p.swing) return;
  const left = pl.t - m.time;
  const need = Math.max(0, hyp(pl.x - p.x, pl.z - p.z) - P.reachGround - 0.4 - 0.5 * Math.max(0, p.edge.perception)) / p.run;
  if (left > 0.12 && need > left) { m.shock = 0; planTouch(m, { not: p }); if (m.plan) { m.plan.handed = true; m.plan.start = m.time; } }      // still fair for you to take, if you make it after all
}
