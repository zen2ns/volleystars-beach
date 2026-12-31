// The whole match: rules, scoring, contacts and player movement. Pure logic, no 3D and no DOM,
// stepped at a fixed 60 Hz, so the tests can play full matches in a blink.
//
// Axes: x is across the court (the sea is at +x), y is up, z is along it with the net at z = 0.
// Team 0 (you) plays at z > 0 (side +1). Team 1 plays at z < 0 (side -1).
import { CONFIG as C } from '../config.js';
import { DT, stepBall, predict, arc, drive, hurry } from './ball.js';
import { edges, skillFor } from './stats.js';
import { aiTick, missChance, planTouch, coverForHuman, chooseSet, chooseSetter, chooseShot, basePos } from './ai.js';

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
          grounded: true, blocking: false, blockLand: -9, swing: null, dive: null, fumble: false, dazed: 0, oops: 0, feeling: null, star: 0, thief: null,
          anim: 'idle', animT: 0,
          air: 'jump', touchKind: '', touchT: 9, five: null, fived: false, mated: false,
          stats: { kills: 0, aces: 0, blocks: 0, digs: 0, touches: 0 },
        };
        p.edge = edges(cards[p.id]);
        p.reflex = p.edge.perception * (p.edge.perception < 0 ? 0.5 : 1);      // diving: high perception helps more than low perception hurts
        p.skill = skillFor(team.skill, p.edge);
        p.run = p.human ? P.speed * (1 + X.speed * p.edge.speed) : p.skill.speed;
        team.players.push(p);
        this.players.push(p);
      }
    }
    this.human = this.players.find((p) => p.human) || null;
    this.ball = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, held: null, hot: 0, stick: 0, dip: 1 };
    this.fives = []; this.wantFive = false;
    this.tight = 0;                        // how close to the net the last spike was hit: 1 = right on it
    this.chain = { pass: 0, set: 0 };      // how clean this team's pass and set were, 0 to 1
    this.boost = 0;                        // extra power the last spike got from them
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

  // A small reaction that changes nothing about the game. It waits until their feet are on the sand, and any touch or jump ends it.
  feel(p, name) { p.feeling = { name, on: false }; }

  feelTick(p) {
    const f = p.feeling;
    if (!f) return;
    if (!f.on) { if (p.grounded && !p.dive && !p.dazed) { f.on = true; this.setAnim(p, f.name); } }
    else if (p.anim !== f.name) p.feeling = null;
    else if (p.animT >= P.feel[f.name]) { p.feeling = null; this.setAnim(p, this.restAnim(p)); }
  }

  restAnim(p) { return this.phase !== 'point' ? 'idle' : p.team.i === this.serving ? 'cheer' : 'sad'; }

  // Whose ball did you just take? Only a teammate who was going to get it: helping out with one they would not reach is a save.
  robbed(p) {
    const pl = this.plan, q = pl && pl.player;
    if (!p.human || !q || q === p || q.team !== p.team || pl.leave || pl.handed || this.struck !== null || q.dive || q.dazed || q.fumble) return null;
    const need = Math.max(0, hyp(pl.x - q.x, pl.z - q.z) - P.easyReach) / q.skill.speed + Math.max(0, pl.start - this.time);
    return need <= Math.max(0, pl.t - this.time) + 0.05 ? q : null;
  }

  // ---------------------------------------------------------------- phases

  toReady() {
    this.phase = 'ready';
    this.phaseT = 0;
    this.plan = null;
    this.passFor = null;                   // who the pass was meant for
    this.setFor = null;                    // (setRun, who got the last few sets, carries over between points)
    this.blockers = [];
    this.touches = 0; this.shock = 0;
    this.lastTeam = null;
    this.lastPlayer = null;
    this.lastKind = null;
    this.rallyTouches = 0;
    this.server = this.serverOf(this.teams[this.serving]);
    this.ball.held = this.server;
    this.ball.hot = 0; this.ball.stick = 0; this.ball.dip = 1;
    this.fives = [];
    this.wantFive = false;
    for (const p of this.players) { p.five = null; p.fived = p.mated = p.fumble = false; }
    this.meter = 0;
    this.charging = false;
    for (const p of this.players) if (!p.dive && !p.dazed && !(p.feeling && p.feeling.on)) this.setAnim(p, 'idle');
    this.dropper = null;                   // who last let the ball slip
    this.struck = null;                    // the team whose player the ball last bounced off, until somebody plays it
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
    const b = this.ball, pl = this.plan, near = (p) => p && p.team !== team && hyp(b.x - p.x, b.z - p.z) < 2.2;
    const dropped = reason === 'out' ? null : near(this.dropper) ? this.dropper : pl && !pl.leave && near(pl.player) ? pl.player : null;
    const star = this.lastKind === 'spike' && this.lastTeam === winner ? this.lastPlayer : null;
    this.plan = null;
    for (const p of this.players) {
      p.swing = null;
      if (!p.dive && !p.dazed && !(p.feeling && p.feeling.on)) this.setAnim(p, p.team === team ? 'cheer' : 'sad');
    }
    if (dropped && !dropped.dazed && !dropped.feeling) this.feel(dropped, 'drop');
    if (star) { star.star = Math.floor(this.rng() * 3); this.feel(star, 'star'); }          // one of three celebrations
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
      if (p.dazed > 0) {                                 // seeing stars: a stumble, and no control for a moment
        p.vx *= 0.9; p.vz *= 0.9; p.dazed -= DT;
        if (p.dazed <= 0) { p.dazed = 0; this.setAnim(p, this.restAnim(p)); }
        this.movePlayer(p);
        continue;
      }
      p.oops = Math.max(0, p.oops - DT);
      if (p.human) this.humanTick(p, inp);
      else aiTick(this, p);
      this.movePlayer(p);
      this.feelTick(p);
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
    if (hit !== 'floor' && this.bodyHit()) return;
    const loser = this.struck ?? this.lastTeam;           // off a body and out counts against them
    if (hit === 'net' || hit === 'tape') { b.hot = 0; this.emit(hit, { x: b.x, y: b.y }); }
    if (hit === 'under' || hit === 'wide') {
      this.endRally(1 - loser, 'out');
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
      } else this.endRally(1 - loser, 'out');
      this.bounce();
    }
    if (hit === 'net') this.netted = true;
  }

  // A ball nobody managed to play does not fly through people: it bounces off them.
  // A spike leaves them dazed; anything softer only leaves them sad about it.
  // It is still in play and does not count as a touch, so a teammate can save it.
  bodyHit() {
    const b = this.ball, f = this.flight, pl = this.plan;
    for (const p of this.players) {
      if (p.dive || p.dazed || !p.grounded || p.swing || p === this.lastPlayer || b.z * p.side < 0 || b.y > 1.95 || b.y < 0.3) continue;
      const dx = b.x - p.x, dz = b.z - p.z;
      if (hyp(dx, dz) > P.body) continue;
      if (!p.fumble) {                                   // somebody may still play it, or it is going out anyway
        if (!f || f.fault || Math.abs(f.x) > this.court.w || Math.abs(f.z) > this.court.l || hyp(b.vx, b.vy, b.vz) < 4) continue;
        if (pl) {
          if (pl.player !== p || !p.human || pl.leave || pl.kind === 'attack') continue;
          const past = hyp(b.vx, b.vz) > 7 && dx * b.vx + dz * b.vz > 0;      // a flat, fast one is already through you
          if (!past && (pl.t > this.time || b.y > 0.85)) continue;           // you still have time to press
        }
      }
      this.bonk(p);
      return true;
    }
    return false;
  }

  bonk(p) {
    const b = this.ball, v = hyp(b.vx, b.vz) || 1, speed = hyp(b.vx, b.vy, b.vz);
    const ux = b.vx / v, uz = b.vz / v, out = 0.9 + Math.min(1.1, speed * 0.08), aside = this.rng() * 1.6 - 0.8;
    b.x = p.x - ux * P.body; b.z = p.side * Math.max(0.3, (p.z - uz * P.body) * p.side);      // back out in front of the body
    b.vx = -ux * out + uz * aside; b.vz = -uz * out - ux * aside; b.vy = this.rng() * 1.1 - 0.2; b.hot = 0; b.dip = 1;
    const spiked = this.lastKind === 'spike' && this.lastTeam !== p.team.i && this.struck === null, push = spiked ? Math.min(2.4, 0.8 + speed * 0.12) : 0.5;
    p.fumble = false; this.struck = p.team.i;
    p.vx = ux * push; p.vz = uz * push;
    p.yaw = Math.atan2(-ux, -uz);
    if (spiked) { p.dazed = P.daze; p.feeling = null; this.setAnim(p, 'dazed'); } else { p.oops = 0.6; this.feel(p, 'drop'); }      // too late to try again straight away
    this.emit('bonk', { player: p, dazed: spiked, x: b.x, y: b.y, z: b.z, speed });
    planTouch(this, { not: p });
  }

  // Is the ball really flying into this person, or just past them?
  headedFor(p) {
    const b = this.ball, v = hyp(b.vx, b.vz), dx = p.x - b.x, dz = p.z - b.z;
    if (v < 0.5) return hyp(dx, dz) < 0.3;
    const t = (dx * b.vx + dz * b.vz) / (v * v), y = b.y + b.vy * t - 4.5 * b.dip * t * t;
    return t > -0.02 && y > 0.45 && Math.abs(dx * b.vz - dz * b.vx) / v < 0.3;
  }

  // They got a hand to it but it slips through: send it into their body.
  slipThrough(p) {
    const b = this.ball, dx = p.x - b.x, dz = p.z - b.z, d = hyp(dx, dz) || 0.01, v = Math.max(5, hyp(b.vx, b.vz)), t = Math.max(0.03, (d - 0.2) / v);
    p.fumble = true; b.dip = 1;
    b.vx = (dx / d) * v; b.vz = (dz / d) * v; b.vy = (clamp(b.y, 0.9, 1.6) - b.y) / t + 4.5 * t;
    this.plan = null;
    this.flight = predict(b, this.court);
  }

  bounce() {
    const b = this.ball;
    b.hot = 0; b.dip = 1;
    b.vy = Math.abs(b.vy) * 0.42;
    b.vx *= 0.5; b.vz *= 0.5;
    if (b.vy < 0.7) { b.vy = 0; b.vx *= 0.8; b.vz *= 0.8; }
  }

  deadBallTick() {
    if (stepBall(this.ball, this.court) !== 'floor') return;
    this.bounce();
  }

  // ---------------------------------------------------------------- touching the ball

  // Went up to block: how long until they can go for a ball again, and how much it still bothers them (1 to 0).
  inBlock(p) { return !p.grounded && p.air === 'block'; }
  unready(p) {
    if (this.inBlock(p)) return (p.vy + Math.sqrt(p.vy * p.vy + 2 * P.g * Math.max(0, p.y))) / P.g + P.fromBlock.wait;
    return Math.max(0, p.blockLand + P.fromBlock.wait - this.time);
  }
  settle(p) { return Math.max(0, this.unready(p) - p.skill.react); }      // on top of their reaction: they can read the ball on the way down
  unsteady(p) { return this.inBlock(p) ? 1 : clamp(1 - (this.time - p.blockLand) / P.fromBlock.time, 0, 1); }

  canTouch(p) {
    if (this.phase !== 'rally' || p.dazed || p.oops || this.inBlock(p)) return false;
    if (this.ball.z * p.side < -0.25) return false;                    // still on the other side
    if (this.lastTeam === p.team.i) {
      const since = this.time - this.touchedAt;
      if (this.lastKind === 'serve' || since < P.touchGap) return false;
      if (this.lastPlayer === p && (this.lastKind !== 'block' || !p.grounded || since < P.blockGap)) return false;   // no double touch
      if (this.touches >= 3) return false;
    }
    return true;
  }

  registerTouch(p, kind, quality, mess = 0) {
    const incoming = this.lastTeam !== p.team.i;
    if (kind !== 'pass' && kind !== 'set') this.chain = { pass: 0, set: 0 };
    if (incoming) this.touches = 0;
    if (kind !== 'serve' && kind !== 'block') this.touches++;
    if (incoming && kind !== 'serve' && kind !== 'block') p.stats.digs++;
    p.stats.touches++;
    this.lastTeam = p.team.i;
    this.lastPlayer = p;
    this.lastKind = kind;
    this.touchedAt = this.time;
    this.shock = S.mess.shock * mess;      // a wild one takes everybody a moment longer to read
    this.netted = false;
    this.struck = null; this.dropper = null;
    this.rallyTouches++;
    this.stats.touches++;
    const b = this.ball;
    this.emit('hit', { kind, player: p, quality, mess, speed: hyp(b.vx, b.vy, b.vz), x: b.x, y: b.y, z: b.z });
    planTouch(this);
  }

  // kind: 'play' (the sensible shot for this moment) | 'over' | 'spike' | 'tip'
  // aim: where on the other court; null lets the AI choose
  contact(p, kind, quality, aim, bySkill = null, how2 = {}) {
    const b = this.ball, side = p.side, robbed = this.robbed(p);
    const speedIn = hyp(b.vx, b.vy, b.vz);
    const nth = this.lastTeam === p.team.i ? this.touches + 1 : 1;
    const q = clamp(quality, 0.03, 1);
    // where a touch goes is down to control (computer players have this in their quality already); perception is for getting to the ball
    const err = (1 - q) * (1 + speedIn / 14) * (p.human ? 1 - X.aim * p.edge.control : 1);
    let done = kind, mess = 0;
    const grade = clamp((q - S.combo.from) / (S.combo.full - S.combo.from), 0, 1);
    this.boost = kind === 'spike' ? this.comboPower() : 0;
    b.hot = 0; b.dip = 1;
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
        hurry(b, 1 + this.boost);                          // after the net has had its say, so none of it is lost
        b.hot = speed > 13.5 && deep < 0.5 ? 1 : 0.4;
      }
    } else if (kind === 'over' || nth >= 3) {
      const to = aim || chooseShot(this, p, true);
      const e = err * 1.5 + 0.2;
      Object.assign(b, arc(b, { x: to.x + this.gauss() * e, y: R, z: to.z + this.gauss() * e }, S.overApex, 0.35));
      done = 'over';
    } else if (nth === 1) {
      mess = this.messOf(p, q, speedIn, how2);
      const meant = this.plan && this.plan.setter;
      this.passFor = meant && meant !== p && meant.team === p.team && !meant.dazed ? meant : chooseSetter(this, p);
      const to = { x: (this.passFor ? this.passX(this.passFor) : side * 0.4) + this.gauss() * err * 1.7, y: 1.95, z: side * S.setterZ };
      to.z += side * Math.abs(this.gauss()) * err * 1.7 - side * err * 0.35;
      this.sendMessy(b, to, side, mess, this.loft(p, 'pass', q));
      done = 'pass';
      this.chain = { pass: grade * (1 - mess), set: 0 };
    } else if (this.tooLate(p, q, how2)) {                 // no time for a set: just keep it up, somewhere the others can reach
      const K = S.scramble, to = { x: b.x * 0.45 + this.gauss() * K.stray, y: 1.95, z: side * (2.6 + Math.abs(b.z) * 0.2 + Math.abs(this.gauss()) * K.stray) };
      if (this.rng() < K.over * (1.4 - q)) to.z = -side * (1.5 + this.rng() * 4);
      Object.assign(b, arc(b, to, this.loft(p, 'pass', q), 0.15));
      done = 'pass'; mess = 0.5;
      this.setFor = null; this.chain = { pass: 0, set: 0 };
    } else {
      const { player, x, z } = chooseSet(this, p, aim), hard = (S.scramble.loose * Math.max(0, Math.abs(b.z) - 3) + S.scramble.rushed * (how2.run || 0)) * (1 - 0.4 * p.edge.control) + this.botch(p, q, 0.7 * (how2.run || 0) + 0.15 * Math.max(0, Math.abs(b.z) - 2.5) + (b.y < 1.2 ? 0.35 : 0) + (p.dive ? 0.4 : 0)) * S.botchSet, off = err + hard;
      this.setFor = player;
      Object.assign(b, arc(b, {
        x: x + this.gauss() * off * 0.8, y: S.spikeY, z: z + side * Math.abs(this.gauss()) * off * 0.7,
      }, this.loft(p, 'set', q)));
      done = 'set'; mess = Math.min(1, hard);
      this.chain.set = grade * (1 - Math.min(1, hard));
    }
    const how = done === 'spike' || done === 'tip' ? 'spike' : b.y > 1.55 ? 'set' : p.dive ? 'dive' : 'bump';
    b.stick = b.stick0 = P.hold[how];
    p.touchKind = how; p.touchT = 0;
    this.setAnim(p, how);
    p.swing = null;
    this.registerTouch(p, done, q, mess);
    if (robbed) { robbed.thief = p; this.feel(robbed, 'angry'); this.emit('steal', { player: p, from: robbed }); }
  }

  // Where across the net a pass meant for this player goes: their side of the court, but not so wide that the set gets awkward.
  passX(q) { return q.side * 0.4 + (basePos(this, q).x - q.side * 0.4) * 0.55; }

  // How messy this first touch comes off (see shot.mess in config.js).
  messOf(p, q, speed, { run = 0, away = 0 }) {
    const K = S.mess, e = p.edge.control * (p.edge.control < 0 ? 0.6 : 1), from = this.lastKind;
    const heat = clamp((speed - K.from) / (K.to - K.from), 0, 1) * (from === 'serve' ? K.serve : from === 'block' ? K.block : 1);
    const calm = (1 - K.control * e) * (p.human ? 1 - K.timing * q : 1);
    const raw = K.heat * heat * calm + (K.run * run * away + (p.dive ? K.dive : 0)) * (1 - K.steady * e) + (p.human ? K.poor * clamp(0.75 - q, 0, 1) : 0) + this.gauss() * K.luck * (0.35 + 0.65 * heat) + this.botch(p, q, 0.6 * heat + 0.6 * run * away + (p.dive ? 0.4 : 0)) * K.botch;
    return clamp((raw - K.calm) / (1 - K.calm), 0, 1);
  }

  // Now and then a pass or set just goes wrong: 0 if not, up to 1. How often is down to control and how difficult the touch was,
  // from 0 (easy) to 1 (and, for you, timing).
  botch(p, q, difficulty) {
    const chance = S.botch * (0.15 + (1 - p.edge.control) ** 2) * (0.5 + S.botchHard * clamp(difficulty, 0, 1)) * (p.human ? clamp(1.6 - q, 0.6, 1.5) : 1);
    return this.rng() < chance ? 0.5 + 0.5 * this.rng() : 0;
  }

  // Sends a pass towards `to`. The messier it is, the more it stays back, strays and comes out low, and it may even cross the net.
  sendMessy(b, to, side, mess, apex) {
    const K = S.mess, { w, l } = this.court;
    if (mess > 0) {
      if (this.rng() < K.over * mess ** 1.3) {
        const t = { x: b.x * 0.6 + this.gauss() * 1.8, y: R, z: -side * (1 + this.rng() * l * 0.65) };
        Object.assign(b, arc(b, t, Math.max(3, apex - 1), 0.1));
        return;
      }
      const stay = K.stay * mess * (0.6 + 0.4 * this.rng()), a = this.rng() * Math.PI * 2, r = K.stray * mess * Math.sqrt(this.rng());
      to.x = clamp(to.x + (b.x - to.x) * stay + Math.cos(a) * r, -w - 2.4, w + 2.4);
      to.z = side * clamp((to.z + (b.z - to.z) * stay) * side + Math.sin(a) * r, 0.5, l + 2.2);
      apex -= K.low * mess * (0.3 + 0.7 * this.rng());
    }
    Object.assign(b, arc(b, to, Math.max(apex, b.y + 0.7)));
  }

  // Is this second touch only a scramble? `reach`: how low they have to take it.
  tooLate(p, q, { run = 0, reach = null }) {
    const K = S.scramble, b = this.ball, low = reach || (b.y < 0.6 ? 'low' : b.y < 1.2 ? 'bump' : 'set');
    const late = (K[low] || 0) + K.run * run + (p.dive ? K.dive : 0) + K.far * Math.max(0, Math.abs(b.z) - 3) + (p.human ? 0.5 * clamp(0.7 - q, 0, 1) : 0) - K.control * p.edge.control + this.gauss() * K.luck;
    return late > K.limit;
  }

  // Extra spike power earned by the pass and set so far.
  comboPower() {
    const c = S.combo, { pass, set } = this.chain;
    return c.power * (c.pass * pass + c.set * set + (1 - c.pass - c.set) * pass * set);
  }

  // How high a pass or set goes. A clean one is just right; the worse the touch, the further too low or too high.
  loft(p, kind, q) {
    const L = S.loft, [under, over] = L[kind], own = p.edge.control;
    const miss = clamp((L.clean - q) / (L.clean - L.worst), 0, 1) * (p.human ? 1 - 0.4 * own : 1) * (0.65 + 0.35 * this.rng());
    return S[kind + 'Apex'] + (this.rng() < 0.5 ? -under : over) * miss + this.gauss() * L.wobble;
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
    else if (this.rivalsHaveBall(p) && Math.abs(p.z) < 1.3) { p.air = 'block'; p.swing = null; }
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
      if (q === p || q.five || q.dive || q.dazed) continue;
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
    const free = team.players.filter((p) => !p.human && !p.five && !p.dive && !p.dazed && !(p.feeling && p.feeling.name === 'star'));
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
      if (p.side === from || p === this.lastPlayer || !p.blocking || p.grounded || Math.abs(p.z) > 1.2) continue;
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
      b.vz = from * (P.stuffed.out[0] + this.rng() * P.stuffed.out[1]);
      b.vx = b.vx * 0.3 + (this.rng() - 0.5) * 3;
      b.vy = -P.stuffed.down[0] - this.rng() * P.stuffed.down[1];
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
    b.hot = 0; b.dip = 1;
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
    const block = p.air === 'block' && !p.grounded;                 // hands are up to block: clicking does nothing until you land
    if ((inp.hit || inp.soft) && live && !p.swing && !block) p.swing = { soft: !inp.hit, t: 0, air: !p.grounded, last: 99 };
    p.blocking = !p.grounded && p.air === 'block' && !p.swing && Math.abs(p.z) < 1.3;

    if (p.swing) {
      const w = p.swing, b = this.ball;
      if (!p.grounded) w.air = true;
      const first = this.lastTeam !== p.team.i;
      const reach = w.air ? P.reachAir : (first ? P.receiveReach : P.reachGround) * (1 + 0.1 * p.edge.perception);
      const d = w.air
        ? hyp(b.x - p.x, b.y - (p.y + P.hand), b.z - (p.z - p.side * 0.25))
        : hyp(b.x - p.x, b.z - p.z);
      const ok = this.canTouch(p);
      if (ok && d < reach && (w.air || (b.y < 2.45 && b.y > 0.12))) {
        const nth = this.lastTeam === p.team.i ? this.touches + 1 : 1;
        const ideal = nth === 1 ? 1.0 : S.setY;
        const now = w.air ? d > w.last || d < 0.5 : b.y <= ideal || (d > w.last && d > 0.8);
        if (now) {
          let q = 1 - Math.max(0, w.t - (first && !w.air ? 0.15 : 0.1)) * 1.9;
          if (w.air) q -= Math.max(0, d - 0.6) * 0.5;
          else q -= clamp((ideal - b.y - 0.25) / ideal, 0, 1) * 0.5 + Math.max(0, hyp(b.vx, b.vy, b.vz) - 12) * 0.012 * (1 - X.dig * p.edge.perception);
          if (first && !w.air) q -= P.fromBlock.you * this.unsteady(p);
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
    const e = p.reflex;
    if (p.dive.miss || b.y > 1.3 || hyp(b.x - p.x - p.dive.x * 0.5, b.z - p.z - p.dive.z * 0.5) > P.diveReach * (1 + X.dive * e)) return;
    if (!p.human && this.lastTeam !== p.team.i && this.rng() < missChance(this, hyp(b.vx, b.vy, b.vz), p.skill) * P.diveMiss * (1 - X.diveHold * e)) { p.dive.miss = true; return; }      // got there, but could not hold it
    this.contact(p, 'play', P.diveTouch + X.diveTouch * e + this.gauss() * 0.08, null);
  }

  movePlayer(p) {
    if (p.dive) {
      p.dive.t += DT;
      const v = p.dive.t < P.diveTime ? P.diveSpeed * (1 + X.dive * p.reflex) : 0;
      p.vx = p.dive.x * v; p.vz = p.dive.z * v;
      if (p.dive.t > P.diveTime + P.diveRecover) { p.dive = null; this.setAnim(p, 'idle'); }
    }
    p.x += p.vx * DT; p.z += p.vz * DT;
    if (!p.grounded) {
      this.airKind(p);
      p.vy -= P.g * DT;
      p.y += p.vy * DT;
      if (p.y <= 0) {
        if (p.air === 'block') p.blockLand = this.time;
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
