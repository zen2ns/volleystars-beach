// What the four numbers on a player's card do. Each goes from 1 to 10 and 5 is average.
//
//  strength    spike and serve power, blocks that hold instead of being spiked through
//  control     how often passes and sets go wrong, accurate spikes and serves, and finding the gap between defenders
//  speed       running
//  perception  reacting, diving further, faster and cleaner, digging spikes and blocked balls, timing blocks, judging balls that are going out
//
// Timing still comes first for you: stats stretch or shrink the result of a good or bad hit.
import { CONFIG as C } from '../config.js';

export const STATS = ['strength', 'control', 'speed', 'perception'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const E = C.stats;

// [7, 8, 5, 5] -> { strength: 0.4, control: 0.6, speed: 0, perception: 0 }: how far from average, -0.8 to 1.
export const edges = (card = []) => Object.fromEntries(STATS.map((k, i) => [k, (clamp(card[i] ?? 5, 1, 10) - 5) / 5]));

// A computer player's skill: the difficulty's skill, moved by their own card.
export function skillFor(base, e) {
  return {
    ...base,
    speed: base.speed * (1 + E.speed * e.speed),
    spike: base.spike * (1 + E.power * e.strength),
    servePower: clamp(base.servePower + 0.25 * e.strength, 0, 1.1),
    q: clamp(base.q + E.touch * e.control, 0.3, 0.97),
    aimErr: base.aimErr * (1 - E.aim * e.control),
    serveErr: base.serveErr * (1 - E.aim * e.control),
    netErr: base.netErr * (1 - E.aim * e.control),
    options: Math.max(1, Math.round(base.options * (1 + 0.8 * e.control))),
    dig: clamp(base.q + E.digTouch * e.perception, 0.3, 0.97),
    react: base.react * (1 - E.react * e.perception),
    whiff: base.whiff * (1 - E.dig * e.perception),
    hold: 1 - 0.6 * e.perception,                          // dropping balls that come off a block
    judge: base.judge * (1 - 0.5 * e.perception),
    block: clamp(base.block + 0.12 * e.perception, 0.1, 0.97),
  };
}

const total = (cards, team) => team.reduce((s, i) => s + cards[i].stats.reduce((a, b) => a + b, 0), 0);

// Picks everybody else for a match: [you, teammates..., rivals...]. Teammates you chose (mates) are always on your side. Friends always get the places first; the made-up
// people only fill what is left over. Teams come out about even in total points.
export function draft(looks, me, size, mates = [], rnd = Math.random) {
  const mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const rest = looks.map((_, i) => i).filter((i) => i !== me && !mates.includes(i)), friends = rest.filter((i) => looks[i].friend), extras = rest.filter((i) => !looks[i].friend);
  let best = null, bestScore = 1e9;
  for (let n = 0; n < 250; n++) {
    const pool = mix([...mix(friends), ...mix(extras)].slice(0, size * 2 - 1 - mates.length)), open = size - 1 - mates.length;
    const mine = [me, ...mates, ...pool.slice(0, open)], theirs = pool.slice(open);
    const score = Math.abs(total(looks, mine) - total(looks, theirs)) + rnd() * 3;
    if (score < bestScore) { bestScore = score; best = [...mine, ...theirs]; }
  }
  return best;
}
