// Plays complete matches with no graphics and checks the rules hold. Open /tests/ to run it.
import { CONFIG as C } from '../src/config.js';
import { Match, DT, emptyInput } from '../src/sim/match.js';
import { botInput } from '../src/sim/bot.js';

export function playMatch(o) {
  const m = new Match(o), bot = {}, bad = [];
  const sets = {}; let run = 0, runMax = 0, mates = 0;
  let blocker = null, blockAt = 0, stars = [0, 0, 0], dazes = 0, drops = 0, knocked = false, kill = null, fives = 0, before3 = '', lastTouch = null, count = 0, side = null, steps = 0;
  const kinds = {};
  const check = (ok, msg) => { if (!ok && bad.length < 5) bad.push(msg + ' @' + m.time.toFixed(2)); };
  while (m.phase !== 'over' && steps++ < 60 * 60 * 40) {
    const before = m.teams.map((t) => t.score);
    m.step(o.idle && m.phase !== 'serve' ? emptyInput() : o.human || o.idle ? botInput(m, bot) : undefined);
    for (const p of m.players) {
      check(Number.isFinite(p.x + p.y + p.z + p.yaw), 'player position is not a number');
      check(p.z * p.side > 0, 'player crossed the net');
    }
    check(Number.isFinite(m.ball.x + m.ball.y + m.ball.z), 'ball position is not a number');
    for (const e of m.events) {
      if (e.type === 'bonk') {
        check(e.dazed === (before3 === 'spike' && !knocked), 'dazed by something other than a spike, or not by one');
        if (e.dazed) dazes++; else drops++; knocked = true;
      }
      if (e.type === 'steal') check(e.player.human && !e.from.human && e.player.team === e.from.team, 'odd steal');
      if (e.type === 'hit') {
        knocked = false;
        kinds[e.kind] = (kinds[e.kind] || 0) + 1;
        if (e.kind === 'spike' || e.kind === 'tip') check(before3 === 'set', 'spike without a set');
        if (e.kind === 'block') check(Math.abs(e.player.z) < 1.4, 'block away from the net');
        before3 = e.kind;
        if (e.kind === 'set' && m.human && e.player.team === m.human.team && !e.player.human) {
          const q = m.setFor; sets[q.id] = (sets[q.id] || 0) + 1; run = q.human ? run + 1 : 0; runMax = Math.max(runMax, run);
        }
        if (e.kind === 'serve') { lastTouch = null; count = 0; side = null; check(e.player === m.server, 'wrong server'); }
        else if (e.kind === 'block') { blocker = e.player; blockAt = m.time; lastTouch = null; count = 0; side = null; }
        else {
          if (e.player.team !== side) { side = e.player.team; count = 0; lastTouch = null; }
          count++;
          check(count <= 3, 'four touches');
          check(lastTouch !== e.player, 'double touch');
          if (e.player === blocker) check(e.player.grounded && m.time - blockAt > 0.35, 'blocker hit it again at once');
          blocker = null;
          lastTouch = e.player;
        }
      }
      if (e.type === 'five') { fives++; if (m.human && e.a.team.i === 0 && !e.a.human && !e.b.human) mates++; check(e.a.team === e.b.team && e.a !== e.b, 'odd high five'); check(e.a.team.i === m.serving, 'high five after losing the point'); }
      if (e.type === 'point') {
        const q = m.players.filter((p) => p.feeling && p.feeling.name === 'star'), won = m.lastKind === 'spike' && m.lastTeam === e.team;
        check(q.length === (won ? 1 : 0) && (!won || q[0] === m.lastPlayer), 'wrong person celebrating a spike'); if (won) stars[q[0].star]++;
        const after = m.teams.map((t) => t.score);
        check(after[0] + after[1] === before[0] + before[1] + 1, 'score jumped');
        check(m.serving === e.team, 'point winner should serve');
      }
    }
    m.events.length = 0;
  }
  const [a, b] = m.teams.map((t) => t.score);
  check(m.phase === 'over', 'match never ended');
  check(fives > 0, 'no high fives');
  if (m.human && m.size > 2 && a > 2) check(mates > 0, 'teammates never high fived each other');
  if (m.human && m.size > 2) check(runMax <= C.human.setRunYou, 'too many sets in a row to you');
  const hi = Math.max(a, b), lo = Math.min(a, b);
  check(hi >= m.points && hi - lo >= 2 && (hi === m.points || hi - lo === 2), 'bad final score ' + a + '-' + b);
  return { m, stars, dazes, drops, a, b, bad, kinds, fives, sets, minutes: m.time / 60 };
}

// n matches of one setup, summed up in one line.
export function runCase({ mode, difficulty, size, n }) {
  let wins = 0, touches = 0, rallies = 0, mins = 0, own = 0, fives = 0; const sets = {}; const why = {}, kinds = {}, bad = [];
  for (let s = 0; s < n; s++) {
    const cards = Array.from({ length: size * 2 }, (_, i) => [1, 2, 3, 4].map((k) => 1 + ((s * 7 + i * 5 + k * k * 3 + size) % 10)));      // all sorts of players
    const r = playMatch({ cards, size, difficulty, seed: 100 + s * 7 + size, human: mode !== 'ai', idle: mode === 'idle' });
    bad.push(...r.bad); wins += r.a > r.b; rallies += r.m.stats.rallies; touches += r.m.stats.touches; mins += r.minutes; fives += r.fives;
    for (const k in r.sets) sets[k] = (sets[k] || 0) + r.sets[k];
    if (r.m.human) own += r.m.human.stats.touches;
    for (const k in r.m.stats.reasons) why[k] = (why[k] || 0) + r.m.stats.reasons[k];
    for (const k in r.kinds) kinds[k] = (kinds[k] || 0) + r.kinds[k];
  }
  const all = Object.values(sets).reduce((x, y) => x + y, 0), split = all ? ` sets ${Object.entries(sets).map(([k, v]) => (k === '0' ? 'you ' : '#' + k + ' ') + Math.round(100 * v / all) + '%').join(' ')} of ${all}` : '';
  const pct = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${Math.round(100 * v / rallies)}`).join(' ');
  return { fails: bad.length, line: `${bad.length ? 'FAIL' : 'ok  '} ${mode.padEnd(4)} ${difficulty.padEnd(6)} ${size}v${size} won ${wins}/${n} touches/rally ${(touches / rallies).toFixed(1)} min ${(mins / n).toFixed(1)} you ${(own / n).toFixed(0)} fives/point ${(fives / rallies).toFixed(1)}${split} | end%: ${pct(why)} ${bad.slice(0, 2).join('; ')}` };
}
