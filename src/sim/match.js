// The whole match: rules, scoring, contacts and player movement. Pure logic, no 3D and no DOM,
// stepped at a fixed 60 Hz, so the tests can play full matches in a blink.
//
// Axes: x is across the court (the sea is at +x), y is up, z is along it with the net at z = 0.
// Team 0 (you) plays at z > 0 (side +1). Team 1 plays at z < 0 (side -1).
import { CONFIG as C } from '../config.js';
import { DT, stepBall, predict, arc, drive } from './ball.js';
import { edges, skillFor } from './stats.js';
import { aiTick, planTouch, coverForHuman, chooseSet, chooseShot, basePos } from './ai.js';

export { DT };
const P = C.player, S = C.shot, X = C.stats, R = C.ball.r;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hyp = Math.hypot;

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What the player can ask for on one step. `hit`, `soft`, `jump` and `dive` are "pressed this step".
export const emptyInput = () => ({
  mx: 0, mz: 0, hit: false, hitHeld: false, soft: false, jump: false, dive: false, turn: 0,          // turn: where you look, -1 (left) to 1 (right)
});

export class Match {
  constructor({ size = 2, difficulty = 'medium', points = 15, seed = 1, human = true, cards = [] } = {}) {      // cards: [strength, control, speed, perception] for each player, yours first
    this.size = size;
    this.points = points;
    this.court = C.court.size[size];
    this.rng = makeRng(seed);
    this.time = 0;
    this.events = [];
    this.players = [];
    this.teams = [1, -1].map((side, i) => ({
      i, side, score: 0, players: [], order: 0,
      skill: C.skill[i === 0 ? C.mates[difficulty] : difficulty],
    }));
    for (const team of this.teams) {
      for (let k = 0; k < size; k++) {
        const p = {
          id: this.players.length, team, side: team.side, slot: k,
          human: human && team.i === 0 && k === 0,
          x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
          yaw: team.side > 0 ? Math.PI : 0,
          grounded: true, blocking: false, swing: null, dive: null,
          anim: 'idle', animT: 0,
          air: 'jump', touchKind: '', touchT: 9, five: null, fived: false, mated: false,
          stats: { kills: 0, aces: 0, blocks: 0, digs: 0, touches: 0 },
        };
        p.edge = edges(cards[p.id]);
        p.skill = skillFor(team.skill, p.edge);
        p.run = p.human ? P.speed * (1 + X.speed * p.edge.speed) : p.skill.speed;
        team.players.push(p);
        this.players.push(p);
      }
    }
    this.human = this.players.find((p) => p.human) || null;
    this.ball = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, held: null, hot: 0, stick: 0 };
    this.fives = []; this.wantFive = false;
    this.tight = 0;                        // how close to the net the last spike was hit: 1 = right on it
    this.setRun = 0;                       // sets in a row: 2 = two to you, -2 = two to the others
    this.serving = this.rng() < 0.5 ? 0 : 1;
    // The team that receives first rotates before its first serve, so start it one step back:
    // either way player 0 (you) is the first to serve for the team.
    const rec = this.teams[1 - this.serving];
    rec.order = 1;
    if (size > 2) for (const p of rec.players) p.slot = (p.slot + 1) % size;
    this.stats = { rallies: 0, touches: 0, longest: 0, reasons: {} };
    this.winner = null;
    for (const p of this.players) {
      const b = basePos(this, p);
      p.x = b.x; p.z = b.z;
    }
    this.toReady();
  }

  gauss() {
    return (this.rng() + this.rng() + this.rng() + this.rng() - 2) * 1.73;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  setAnim(p, name) { p.anim = name; p.animT = 0; }

  // ---------------------------------------------------------------- phases

  toReady() {
    this.phase = 'ready';
    this.phaseT = 0;
    this.plan = null;
    this.setFor = null;                    // (setRun, who got the last few sets, carries over between points)
    this.blockers = [];
    this.touches = 0;
    this.lastTeam = null;
    this.lastPlayer = null;
    this.lastKind = null;
    this.rallyTouches = 0;
    this.server = this.serverOf(this.teams[this.serving]);
    this.ball.held = this.server;
    this.ball.hot = 0; this.ball.stick = 0;
    this.fives = [];
    this.wantFive = false;
    for (const p of this.players) { p.five = null; p.fived = p.mated = false; }
    this.meter = 0;
    this.charging = false;
    for (const p of this.players) if (!p.dive) this.setAnim(p, 'idle');
    this.serveDelay = 0.7 + this.rng() * 0.7;
    this.pendingServe = null;
  }

  // In 2v2 partners take turns. From 3v3 up everyone rotates and slot 0 (back right) serves.
  serverOf(team) {
    return this.size === 2 ? team.players[team.order % 2] : team.players.find((p) => p.slot === 0);
  }

  serveSpot(p) {
    return { x: p.side * this.court.w * 0.45, z: p.side * (this.court.l + 0.45) };
  }

  sideOut(team) {
    team.order++;
    if (this.size > 2) for (const p of team.players) p.slot = (p.slot + this.size - 1) % this.size;
  }

  endRally(winner, reason, player = null) {
    if (this.phase !== 'rally') return;
    const team = this.teams[winner];
    team.score++;
    this.stats.rallies++;
    this.stats.longest = Math.max(this.stats.longest, this.rallyTouches);
    this.stats.reasons[reason] = (this.stats.reasons[reason] || 0) + 1;
    const stat = { ace: 'aces', kill: 'kills', block: 'blocks' }[reason];
    if (player && stat) player.stats[stat]++;
    if (this.serving !== winner) { this.serving = winner; this.sideOut(team); }
    this.phase = 'point';
    this.phaseT = 0;
    this.plan = null;
    for (const p of this.players) {
      p.swing = null;
      if (!p.dive) this.setAnim(p, p.team === team ? 'cheer' : 'sad');
    }
    this.emit('point', { team: winner, reason, player });
    const other = this.teams[1 - winner];
    if (team.score >= this.points && team.score - other.score >= C.match.winBy) this.winner = winner;
  }

  // ---------------------------------------------------------------- main step

  step(input) {
    this.time += DT;
    this.phaseT += DT;
    const inp = input || emptyInput();

    for (const p of this.players) {
      p.animT += DT; p.touchT += DT;
      if (p.human) this.humanTick(p, inp);
      else aiTick(this, p);
      this.movePlayer(p);
    }
    this.separate();

    if (this.phase === 'ready' || this.phase === 'serve') this.serveTick(inp);
    if (this.phase === 'rally') this.rallyTick();
    else if (this.phase === 'point' || this.phase === 'over') {
      if (!this.ball.held) this.deadBallTick();
      this.fivesTick();
      if (this.phase === 'point' && this.phaseT > C.match.pointPause && (!this.fives.length || this.phaseT > 5)) {
        if (this.winner !== null) {
          this.phase = 'over';
          this.phaseT = 0;
          for (const p of this.players) this.setAnim(p, p.team.i === this.winner ? 'cheer' : 'sad');
          this.emit('over', { team: this.winner });
        } else this.toReady();
      }
    }
  }

  serveTick(inp) {
    const s = this.server;
    this.ball.x = s.x + Math.cos(s.yaw) * 0.0;
    this.ball.z = s.z - s.side * 0.42;
    this.ball.y = 1.02;
    this.ball.vx = this.ball.vy = this.ball.vz = 0;
    if (this.phase === 'ready') {
      const spot = this.serveSpot(s);
      const there = hyp(s.x - spot.x, s.z - spot.z) < 0.35;
      if ((there && this.phaseT > C.match.readyTime) || this.phaseT > 6) {
        this.phase = 'serve';
        this.phaseT = 0;
        this.emit('whistle');
      }
      return;
    }
    if (this.pendingServe) {
      // the toss: ball rises to the hitting hand
      const q = this.pendingServe;
      q.t += DT;
      this.ball.y = 1.02 + (S.serveY - 1.02) * Math.sin(Math.min(1, q.t / 0.3) * Math.PI / 2);
      if (q.t >= 0.3) this.launchServe(s, q);
      return;
    }
    if (s.human) {
      if (inp.hit) { this.charging = true; this.meterT = 0; }
      if (this.charging) {
        this.meterT += DT;
        const c = (this.meterT * 0.95) % 2;          // fills, then falls back
        this.meter = c <= 1 ? c : 2 - c;
        if (!inp.hitHeld && this.meterT > 0.05) {
          this.charging = false;
          const m = this.meter;
          const perfect = m >= 0.72 && m <= 0.9;
          this.pendingServe = {
            t: 0, ...this.viewTarget('serve', this.ball, inp), power: (perfect ? 1 : Math.min(m, 0.8) * 0.85) * (1 + 0.15 * s.edge.strength),
            err: (perfect ? 0.15 : m > 0.9 ? 1.5 : 0.35 + (0.72 - Math.min(m, 0.72)) * 0.6) * (1 - X.aim * s.edge.control),
            quality: perfect ? 1 : 0.5,
          };
          this.setAnim(s, 'serve');
        }
      }
    } else if (this.phaseT > this.serveDelay) {
      const k = s.skill, w = this.court.w, l = this.court.l;
      this.pendingServe = {
        t: 0, x: (this.rng() * 2 - 1) * (w - 0.9), z: -s.side * (l * (0.45 + this.rng() * 0.42)),
        power: clamp(k.servePower + this.gauss() * 0.15, 0, 1), err: k.serveErr, quality: 0.5,
      };
      this.setAnim(s, 'serve');
    }
  }

  launchServe(p, q) {
    const b = this.ball;
    b.held = null;
    b.y = S.serveY;
    this.phase = 'rally';
    this.phaseT = 0;
    this.pendingServe = null;
    this.touches = 0;
    const to = { x: q.x + this.gauss() * q.err * 0.6, y: R, z: q.z + this.gauss() * q.err * 0.6 };
    Object.assign(b, drive(b, to, 1.75 - q.power * 0.75, 0.12 + this.gauss() * 0.08));
    b.hot = q.power > 0.85 ? 1 : 0;
    this.registerTouch(p, 'serve', q.quality);
  }

  rallyTick() {
    const b = this.ball;
    if (b.stick > 0) { b.stick -= DT; return; }          // pressed against somebody's hands for a moment
    coverForHuman(this);
    this.tryBlock();
    if (this.phase !== 'rally') return;
    const hit = stepBall(b, this.court);
    if (hit === 'net' || hit === 'tape') { b.hot = 0; this.emit(hit, { x: b.x, y: b.y }); }
    if (hit === 'under' || hit === 'wide') {
      this.endRally(1 - this.lastTeam, 'out');
    } else if (hit === 'floor') {
      const { w, l } = this.court;
      const inside = Math.abs(b.x) <= w + R * 0.7 && Math.abs(b.z) <= l + R * 0.7;
      this.emit('floor', { x: b.x, z: b.z, speed: hyp(b.vx, b.vy, b.vz), inside });
      if (inside) {
        const floorTeam = b.z > 0 ? 0 : 1;
        const won = 1 - floorTeam;
        let reason = 'point';
        if (won !== this.lastTeam) reason = this.lastKind === 'serve' || this.netted ? 'net' : 'drop';
        else if (this.lastKind === 'serve') reason = 'ace';
        else if (this.lastKind === 'block') reason = 'block';
        else if (this.lastKind === 'spike' || this.lastKind === 'tip') reason = 'kill';
        this.endRally(won, reason, won === this.lastTeam ? this.lastPlayer : null);
      } else this.endRally(1 - this.lastTeam, 'out');
      this.bounce();
    }
    if (hit === 'net') this.netted = true;
  }

  bounce() {
    const b = this.ball;
    b.hot = 0;
    b.vy = Math.abs(b.vy) * 0.42;
    b.vx *= 0.5; b.vz *= 0.5;
    if (b.vy < 0.7) { b.vy = 0; b.vx *= 0.8; b.vz *= 0.8; }
  }

  deadBallTick() {
    if (stepBall(this.ball, this.court) === 'floor') this.bounce();
  }

  // ---------------------------------------------------------------- touching the ball

  canTouch(p) {
    if (this.phase !== 'rally') return false;
    if (this.ball.z * p.side < -0.25) return false;                    // still on the other side
    if (this.lastTeam === p.team.i) {
      if (this.lastKind === 'serve') return false;
      if (this.lastPlayer === p && this.lastKind !== 'block') return false;   // no double touch
      if (this.touches >= 3) return false;
    }
    return true;
  }

  registerTouch(p, kind, quality) {
    const incoming = this.lastTeam !== p.team.i;
    if (incoming) this.touches = 0;
    if (kind !== 'serve' && kind !== 'block') this.touches++;
    if (incoming && kind !== 'serve' && kind !== 'block') p.stats.digs++;
    p.stats.touches++;
    this.lastTeam = p.team.i;
    this.lastPlayer = p;
    this.lastKind = kind;
    this.netted = false;
    this.rallyTouches++;
    this.stats.touches++;
    const b = this.ball;
    this.emit('hit', { kind, player: p, quality, speed: hyp(b.vx, b.vy, b.vz), x: b.x, y: b.y, z: b.z });
    planTouch(this);
  }

  // kind: 'play' (the sensible shot for this moment) | 'over' | 'spike' | 'tip'
  // aim: where on the other court; null lets the AI choose
  contact(p, kind, quality, aim, bySkill = null) {
    const b = this.ball, side = p.side;
    const speedIn = hyp(b.vx, b.vy, b.vz);
    const nth = this.lastTeam === p.team.i ? this.touches + 1 : 1;
    const q = clamp(quality, 0.03, 1);
    // digs lean on perception, everything after on control (computer players have this in their quality already)
    const err = (1 - q) * (1 + speedIn / 14) * (p.human ? 1 - X.aim * (nth === 1 ? p.edge.perception : p.edge.control) : 1);
    let done = kind;
    b.hot = 0;
    b.y = Math.max(b.y, 0.35);

    if (kind === 'spike' || kind === 'tip') {
      const k = bySkill;
      const to = aim || chooseShot(this, p);
      const e = k ? k.aimErr : (0.15 + (1 - q) * 1.3) * (1 - X.aim * p.edge.control);
      if (kind === 'tip') {
        const t = { x: to.x + this.gauss() * e * 0.5, y: R, z: -side * clamp(Math.abs(to.z), 1.2, 3.6) };
        Object.assign(b, arc(b, t, b.y + 0.35, 0.45));
      } else {
        // from deep behind the net: less power, and no steep angle
        const off = Math.abs(b.z), deep = clamp((off - S.deepFrom) / (S.deepTo - S.deepFrom), 0, 1);
        this.tight = Math.pow(clamp((S.attackZ - off) / (S.attackZ - S.tight), 0, 1), 1.8);
        const depth = Math.max(Math.abs(to.z), this.court.l * (0.4 + S.deepAngle * deep) * (deep > 0));
        const speed = (k ? k.spike * (1 + this.gauss() * 0.08)
          : (C.human.spikeSlow + (C.human.spikeFast - C.human.spikeSlow) * q) * (1 + X.power * p.edge.strength));
        const t = { x: to.x + this.gauss() * e, y: R, z: -side * depth + this.gauss() * e };
        const clear = k ? 0.12 + this.gauss() * k.netErr : 0.02 + q * 0.12;
        let v = drive(b, t, hyp(t.x - b.x, b.y, t.z - b.z) / speed, clear);
        if (deep) v = drive(b, t, (t.z - b.z) / v.vz / (1 - S.deepPower * deep), clear);
        Object.assign(b, v);
        b.hot = speed > 13.5 && deep < 0.5 ? 1 : 0.4;
      }
    } else if (kind === 'over' || nth >= 3) {
      const to = aim || chooseShot(this, p, true);
      const e = err * 1.5 + 0.2;
      Object.assign(b, arc(b, { x: to.x + this.gauss() * e, y: R, z: to.z + this.gauss() * e }, S.overApex, 0.35));
      done = 'over';
    } else if (nth === 1) {
      const to = { x: side * 0.4 + this.gauss() * err * 1.7, y: 1.95, z: side * S.setterZ };
      to.z += side * Math.abs(this.gauss()) * err * 1.7 - side * err * 0.35;
      Object.assign(b, arc(b, to, S.passApex + this.gauss() * err * 0.8));
      done = 'pass';
    } else {
      const { player, x, z } = chooseSet(this, p, aim);
      this.setFor = player;
      Object.assign(b, arc(b, {
        x: x + this.gauss() * err * 0.8, y: S.spikeY, z: z + side * Math.abs(this.gauss()) * err * 0.7,
      }, S.setApex));
      done = 'set';
    }
    const how = done === 'spike' || done === 'tip' ? 'spike' : b.y > 1.55 ? 'set' : p.dive ? 'dive' : 'bump';
    b.stick = b.stick0 = P.hold[how];
    p.touchKind = how; p.touchT = 0;
    this.setAnim(p, how);
    p.swing = null;
    this.registerTouch(p, done, q);
  }

  // Has this team just been given a set to attack?
  isSet(team) { return this.phase === 'rally' && this.lastTeam === team.i && this.lastKind === 'set' && this.touches === 2; }
  rivalsHaveBall(p) { return this.phase === 'rally' && this.ball.z * p.side < 0.3 && this.lastTeam !== p.team.i; }

  // What a jump is for. It starts as a plain jump and can turn into an attack (you were set) or a block
  // (a rival has the ball and you are at the net), but never changes back in mid air.
  airKind(p) {
    if (p.air !== 'jump') return;
    const b = this.ball;
    if (this.isSet(p.team) && this.lastPlayer !== p && ((this.plan && this.plan.player === p) || hyp(b.x - p.x, b.z - p.z) < 2)) p.air = 'attack';
    else if (this.rivalsHaveBall(p) && Math.abs(p.z) < 1.3) p.air = 'block';
  }

  // ---------------------------------------------------------------- high fives

  startFive(a, b) {
    this.fives.push({ a, b, t: 0, clap: -1 });
    a.five = b.five = this.fives[this.fives.length - 1];
    for (const p of [a, b]) this.setAnim(p, 'idle');
  }

  // You, with whoever is nearest (somebody new first, if you go again).
  humanFive(p) {
    let best = null, bestD = 1e9;
    for (const q of p.team.players) {
      if (q === p || q.five || q.dive) continue;
      const d = hyp(q.x - p.x, q.z - p.z) + (q.fived && p.fived ? 50 : 0);
      if (d < bestD) { best = q; bestD = d; }
    }
    if (best) { this.wantFive = false; this.startFive(p, best); }
  }

  // Computer players on the winning side find each other, your teammates too. Whoever is nearest to you holds on for
  // a moment in case you want one first.
  autoFives() {
    if (this.phase !== 'point' || this.phaseT < 0.35 || this.phaseT > 2) return;
    const team = this.teams[this.serving], you = team.players.find((p) => p.human);
    const free = team.players.filter((p) => !p.human && !p.five && !p.dive);
    if (you && !you.fived && !you.five && this.phaseT < 0.9 && free.length) {
      const near = free.reduce((a, b) => (hyp(a.x - you.x, a.z - you.z) <= hyp(b.x - you.x, b.z - you.z) ? a : b));
      free.splice(free.indexOf(near), 1);
    }
    for (const p of free) {
      if (p.mated || p.five) continue;
      const mate = free.filter((q) => q !== p && !q.five).sort((a, b) => (a.mated - b.mated) || hyp(a.x - p.x, a.z - p.z) - hyp(b.x - p.x, b.z - p.z))[0];
      if (mate) this.startFive(p, mate);
    }
  }

  fivesTick() {
    this.autoFives();
    for (const f of this.fives) {
      const { a, b } = f, d = hyp(a.x - b.x, a.z - b.z);
      f.t += DT;
      if (f.clap >= 0) f.clap += DT;
      else if (f.t > 0.3 && Math.abs(d - P.fiveGap) < 0.1 && a.grounded && b.grounded) {
        f.clap = 0; a.fived = b.fived = true;
        if (!a.human && !b.human) a.mated = b.mated = true;
        this.emit('five', { a, b, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      }
      f.over = f.clap > 0.5 || (f.clap < 0 && f.t > 2.2);
      if (f.over) for (const p of [a, b]) { p.five = null; this.setAnim(p, p.team.i === this.serving ? 'cheer' : 'idle'); }
    }
    this.fives = this.fives.filter((f) => !f.over);
  }

  // Meet in the middle, face to face.
  fiveMove(p) {
    const f = p.five, q = f.a === p ? f.b : f.a, dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz) || 1;
    if (f.clap >= 0) this.steer(p, 0, 0);
    else { const go = (d - P.fiveGap) / 2; this.moveTo(p, p.x + (dx / d) * go, p.z + (dz / d) * go, 4.6); }
    this.face(p, dx, dz);
  }

  // Hands above the net. A ball crossing the net plane into them is stuffed, slowed or deflected.
  tryBlock() {
    const b = this.ball;
    if (b.vz === 0 || this.lastKind === 'serve' || this.lastTeam === null) return;
    const from = Math.sign(-b.vz);                       // side the ball comes from
    if (b.z * from <= 0) return;
    const nz = b.z + b.vz * DT;
    if (nz * from > 0) return;
    if (b.y < C.court.netTop - 0.05) return;
    const tight = this.lastKind === 'spike' ? this.tight : 0;            // close to the net there is no room to hit around the hands
    const wide = P.blockHalfWidth * (this.lastKind === 'spike' ? S.openBlock + S.tightBlock * tight : 1);
    let best = null, bestD = wide;
    for (const p of this.players) {
      if (p.side === from || !p.blocking || p.grounded || Math.abs(p.z) > 1.2) continue;
      const d = Math.abs(p.x - b.x);
      if (d < bestD && b.y < p.y + P.hand + 0.42 && b.y > p.y + 0.9) { best = p; bestD = d; }
    }
    if (!best) return;
    const centre = 1 - bestD / wide;
    // strength against strength: a strong blocker sends it back, a weak one gets spiked through
    const hitter = this.lastPlayer, edge = best.edge.strength - (this.lastKind === 'spike' && hitter ? hitter.edge.strength : 0);
    const through = this.lastKind === 'spike' ? clamp(-edge * X.block * (1.3 - centre * 0.5), 0, 0.45) : 0;
    const roll = this.rng(), stuff = clamp(0.3 + 0.4 * centre + X.block * edge * 0.7 + S.tightBlock * 0.24 * tight, 0.08, 0.88);
    const speed = hyp(b.vx, b.vz);
    if (this.rng() < through) {                          // straight through the hands, a little slower
      b.vz *= 0.8; b.vx = b.vx * 0.8 + (this.rng() - 0.5) * 1.5;
      b.vy = Math.max(b.vy, -1.5);
      b.z = -from * 0.05;
    } else if (roll < stuff) {                                  // straight back down
      b.vz = from * (3.2 + this.rng() * 2.5);
      b.vx = b.vx * 0.3 + (this.rng() - 0.5) * 3;
      b.vy = -2 - this.rng() * 2;
      b.z = from * 0.05;
    } else if (roll < stuff + 0.35) {                    // soft touch, team can play on
      b.vz = -from * (1.2 + this.rng() * 2);
      b.vx = b.vx * 0.3 + (this.rng() - 0.5) * 2;
      b.vy = 4.5 + this.rng() * 1.5;
      b.z = -from * 0.05;
    } else {                                             // off the hands and away
      b.vz = -from * speed * 0.55;
      b.vx = b.vx * 0.5 + Math.sign(b.x - best.x || 1) * (2 + this.rng() * 3);
      b.vy = 2 + this.rng() * 2.5;
      b.z = -from * 0.05;
    }
    b.hot = 0;
    this.touches = 0;
    this.lastTeam = null;                                // a block does not use up a touch
    this.registerTouch(best, 'block', centre);
    this.touches = 0;
  }

  // ---------------------------------------------------------------- the human

  humanTick(p, inp) {
    const idle = this.phase === 'ready' || this.phase === 'point';
    const isServer = this.server === p && (this.phase === 'ready' || this.phase === 'serve');
    let mx = inp.mx, mz = inp.mz;
    const m = hyp(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }

    if (p.five) { this.fiveMove(p); return; }
    if (this.phase === 'over') { this.steer(p, 0, 0); return; }
    if (this.phase === 'point' && this.serving === p.team.i && !p.dive && p.grounded) {
      if (inp.hit && this.phaseT > 0.3) this.wantFive = true;      // if everybody is busy, you get the first one free
      if (this.wantFive) { this.humanFive(p); if (p.five) return; }
    }
    if (isServer) {
      if (this.phase === 'ready') { const s = this.serveSpot(p); this.moveTo(p, s.x, s.z, p.run); } else {
        const w = this.court.w;                          // shuffle along the baseline
        const free = !this.charging && !this.pendingServe;
        this.steer(p, free && ((mx > 0 && p.x < w) || (mx < 0 && p.x > -w)) ? mx * 3 : 0, 0);
        p.z = this.serveSpot(p).z;
      }
      const a = this.viewAngle(inp.turn);
      this.face(p, Math.sin(a), -p.side * Math.cos(a));
      return;
    }
    if (p.dive) {
      this.diveTouch(p);
      return;
    }
    if (idle && m < 0.1) {                               // stroll back into place between points
      const b = basePos(this, p);
      if (this.phase === 'ready') this.moveTo(p, b.x, b.z, p.run * 0.8); else this.steer(p, 0, 0);
      return;
    }
    const live = this.phase === 'rally';
    const air = p.grounded ? 1 : 0.55;
    let vx = mx * p.run * air, vz = mz * p.run * air;

    if (inp.jump && p.grounded) this.jump(p);
    if (inp.dive && p.grounded && live) {
      const dx = m > 0.1 ? mx : this.ball.x - p.x, dz = m > 0.1 ? mz : this.ball.z - p.z;
      this.dive(p, dx, dz);
      return;
    }
    const block = p.air === 'block' && !p.grounded && this.rivalsHaveBall(p);
    if ((inp.hit || inp.soft) && live && !p.swing && !block) p.swing = { soft: !inp.hit, t: 0, air: !p.grounded, last: 99 };
    p.blocking = !p.grounded && p.air === 'block' && !p.swing && Math.abs(p.z) < 1.3;

    if (p.swing) {
      const w = p.swing, b = this.ball;
      if (!p.grounded) w.air = true;
      const reach = w.air ? P.reachAir : P.reachGround * (1 + 0.1 * p.edge.perception);
      const d = w.air
        ? hyp(b.x - p.x, b.y - (p.y + P.hand), b.z - (p.z - p.side * 0.25))
        : hyp(b.x - p.x, b.z - p.z);
      const ok = this.canTouch(p);
      if (ok && d < reach && (w.air || (b.y < 2.45 && b.y > 0.12))) {
        const nth = this.lastTeam === p.team.i ? this.touches + 1 : 1;
        const ideal = nth === 1 ? 1.0 : S.setY;
        const now = w.air ? d > w.last || d < 0.5 : b.y <= ideal || (d > w.last && d > 0.8);
        if (now) {
          let q = 1 - Math.max(0, w.t - 0.1) * 1.9;
          if (w.air) q -= Math.max(0, d - 0.6) * 0.5;
          else q -= clamp((ideal - b.y - 0.25) / ideal, 0, 1) * 0.6 + Math.max(0, hyp(b.vx, b.vy, b.vz) - 12) * 0.02 * (1 - X.dig * p.edge.perception);
          const spike = w.air && this.isSet(p.team);       // only a set can be spiked
          const kind = spike ? (w.soft ? 'tip' : 'spike') : w.soft ? 'over' : 'play';
          const aim = kind === 'play' && nth < 3 ? { x: inp.turn * this.court.w * 0.72 } : this.viewTarget(kind === 'play' ? 'over' : kind, b, inp);
          this.contact(p, kind, q, aim);
          return;
        }
      }
      w.last = d;
      if (ok && d < reach + 0.7) {                       // gentle pull towards the ball
        const n = hyp(b.x - p.x, b.z - p.z) || 1;
        vx += ((b.x - p.x) / n) * P.assist * Math.min(1, n * 2);
        vz += ((b.z - p.z) / n) * P.assist * Math.min(1, n * 2);
      }
      w.t += DT;
      if (w.t > P.swingWindow) { p.swing = null; if (!w.air) this.setAnim(p, 'whiff'); else if (p.air === 'attack') this.setAnim(p, 'spike'); }
    }
    this.steer(p, vx, vz);
    const b = this.ball;
    if (live && hyp(b.x - p.x, b.z - p.z) > 0.8 && b.z * p.side > -1) this.face(p, b.x - p.x, b.z - p.z - p.side * 2);
    else this.face(p, 0, -p.side);
  }

  // ---------------------------------------------------------------- bodies

  steer(p, vx, vz) {
    const a = (p.grounded ? P.accel : P.accel * 0.35) * (1 + X.speed * p.edge.speed) * DT;
    const dx = vx - p.vx, dz = vz - p.vz, d = hyp(dx, dz);
    const k = d > a ? a / d : 1;
    p.vx += dx * k; p.vz += dz * k;
  }

  moveTo(p, x, z, speed) {
    const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz);
    if (d < 0.04) { this.steer(p, 0, 0); return d; }
    const v = Math.min(speed, d * 9);
    this.steer(p, (dx / d) * v, (dz / d) * v);
    return d;
  }

  face(p, dx, dz) {
    const want = Math.atan2(dx, dz);
    let d = want - p.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.yaw += d * 0.2;
  }

  jump(p) {
    p.grounded = false;
    p.air = 'jump'; this.airKind(p);
    p.vy = P.jumpV;
    this.setAnim(p, 'jump');
    this.emit('jump', { player: p });
  }

  dive(p, dx, dz) {
    const d = hyp(dx, dz) || 1;
    p.dive = { t: 0, x: dx / d, z: dz / d };
    p.swing = null;
    p.yaw = Math.atan2(dx, dz);
    this.setAnim(p, 'dive');
    this.emit('dive', { player: p });
  }

  // A diving player digs anything low that comes within reach; no extra press needed.
  diveTouch(p) {
    const b = this.ball;
    if (p.dive.t > P.diveTime + 0.12 || !this.canTouch(p)) return;
    if (b.y < 1.3 && hyp(b.x - p.x - p.dive.x * 0.5, b.z - p.z - p.dive.z * 0.5) < 1.05 * (1 + 0.1 * p.edge.perception)) this.contact(p, 'play', 0.55 + X.digTouch * 2 * p.edge.perception, null);
  }

  movePlayer(p) {
    if (p.dive) {
      p.dive.t += DT;
      const v = p.dive.t < P.diveTime ? P.diveSpeed : 0;
      p.vx = p.dive.x * v; p.vz = p.dive.z * v;
      if (p.dive.t > P.diveTime + P.diveRecover) { p.dive = null; this.setAnim(p, 'idle'); }
    }
    p.x += p.vx * DT; p.z += p.vz * DT;
    if (!p.grounded) {
      this.airKind(p);
      p.vy -= P.g * DT;
      p.y += p.vy * DT;
      if (p.y <= 0) {
        p.y = 0; p.vy = 0; p.grounded = true; p.blocking = false;
        if (p.anim === 'jump' || p.anim === 'spike') this.setAnim(p, 'idle');
        this.emit('land', { player: p });
      }
    }
    const { w, l } = this.court;
    p.x = clamp(p.x, -w - 3.2, w + 3.2);
    p.z = p.side * clamp(p.z * p.side, 0.42, l + 3.6);
  }

  separate() {
    for (const t of this.teams) {
      for (let i = 0; i < t.players.length; i++) {
        for (let j = i + 1; j < t.players.length; j++) {
          const a = t.players[i], b = t.players[j];
          const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz);
          if (d < 0.62) {
            const n = d || 1, push = (0.62 - d) * 0.25;
            const ux = d ? dx / n : 1, uz = dz / n;
            a.x -= ux * push; a.z -= uz * push; b.x += ux * push; b.z += uz * push;
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- hints for the HUD

  // How far you are looking to the side, in radians.
  viewAngle(turn) {
    const serving = this.server === this.human && (this.phase === 'serve' || this.phase === 'ready');
    return clamp(turn, -1, 1) * (serving ? C.aim.serve : C.aim.view) * Math.PI / 180;
  }

  // Distance from a spot to the nearest rival of yours.
  gapAt(x, z) { return Math.min(...this.teams[1].players.map((q) => hyp(q.x - x, q.z - z))); }

  // Where a shot lands when it is hit from `from` in the direction you are looking: front, middle or back of the court,
  // and always near the front if you are pulling back (S). A sharp angle lands shorter, so the
  // ball keeps your direction and still comes down inside the sideline.
  viewTarget(kind, from, { turn, mz }) {
    const { w, l } = this.court, side = this.human.side, slope = Math.tan(this.viewAngle(turn)), back = Math.max(0, from.z * side), edge = w - 0.35;
    const [a, z] = (mz > 0.3 ? C.aim.short : C.aim.depth)[kind] || [0, 0];
    const land = (d) => from.x + slope * (back + d);
    let deep = kind === 'tip' ? C.aim.tip : l * (a + (z - a) * this.rng());
    // good control finds the gap: along the way you are looking, it goes where fewer rivals are
    if (kind !== 'tip') for (let i = Math.round((this.human.edge.control + 0.8) * 2.2), gap = this.gapAt(land(deep), -side * deep); i > 0; i--) {
      const d = l * (a + (z - a) * this.rng()), g = this.gapAt(land(d), -side * d);
      if (g > gap) { gap = g; deep = d; }
    }
    let x = from.x + slope * (back + deep);
    if (kind !== 'tip' && Math.abs(x) > edge && slope) {
      deep = clamp((Math.sign(x) * edge - from.x) / slope - back, Math.min(deep, l * 0.35), deep);
      x = from.x + slope * (back + deep);
    }
    return { x: clamp(x, -edge, edge), z: -side * deep };
  }

  cue() {
    const p = this.human;
    if (!p) return null;
    if (this.phase === 'serve' && this.server === p && !this.pendingServe) return { kind: 'serve', charging: this.charging };
    if (this.phase === 'point' && this.serving === p.team.i && this.phaseT > 0.5 && !p.five && !p.fived) return { kind: 'five' };
    if (this.phase !== 'rally') return null;
    const pl = this.plan;
    if (pl && pl.player === p) {
      const left = pl.t - this.time;
      if (pl.leave) return { kind: 'leave', x: pl.x, z: pl.z, left };
      if (pl.kind === 'attack') {
        const rise = P.jumpV / P.g;
        return { kind: !p.grounded ? 'swing' : left < rise + 0.12 ? 'jump' : 'attack', x: pl.x, z: pl.z, left };
      }
      return { kind: left < 0.22 ? 'hit' : 'yours', touch: pl.nth, x: pl.x, z: pl.z, left };
    }
    if (pl && pl.kind === 'attack' && pl.team !== p.team && Math.abs(p.z) < 2.4) {
      const left = pl.t - this.time;
      return { kind: left < 0.36 ? 'blockNow' : 'block', x: pl.x, z: p.side * 0.6, left };
    }
    return null;
  }
}
