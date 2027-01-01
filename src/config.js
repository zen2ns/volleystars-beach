// Every value you might want to tune lives here. Distances are metres, times are seconds.

export const CONFIG = {
  // What the start menu shows the first time someone opens the game.
  defaults: {
    teamSize: 2,          // 2 to 6
    difficulty: 'medium', // easy | medium | hard
    points: 15,           // 7 | 11 | 15 | 21
    sensitivity: 1,
    look: 0,              // index into LOOKS (looks.js)
    mates: [],            // the teammates you picked, as indexes into LOOKS; -1 or missing: anybody
    muted: false,
    quality: 'high',      // high | low
  },

  match: { winBy: 2, pointPause: 2.1, readyTime: 1.1 },

  court: {
    // half width / half length for each team size
    size: {
      2: { w: 4.0, l: 8.0 },
      3: { w: 4.25, l: 8.0 },
      4: { w: 4.5, l: 8.5 },
      5: { w: 4.75, l: 8.75 },
      6: { w: 5.0, l: 9.0 },
    },
    netTop: 2.3,
    netBottom: 1.35,
    antenna: 0.3,         // how far past the sideline a ball may still cross
  },

  ball: { r: 0.2, g: 9 },

  player: {
    speed: 5.7,
    accel: 42,
    jumpV: 5.6,
    g: 14,
    reachGround: 1.25,    // how far away you can pass or set from
    reachAir: 1.15,       // hand to ball distance for a spike
    hand: 1.95,           // height of the raised hands above the feet
    swingWindow: 0.46,    // a press this early still counts
    perfect: 0.8,         // timing quality that counts as PERFECT
    assist: 3.2,          // m/s of gentle pull towards the ball while swinging
    receiveReach: 1.42,   // the same for you on the first touch, which is a bit more forgiving
    easyReach: 0.6,       // balls this close need no run: computer players rarely drop them
    closeBall: 0.9,       // a hard ball passing this close to a computer player is played as it arrives
    softBall: 11,         // spikes slower than this (m/s) are soft
    closeSoft: 1.5,       // soft spikes count as close from this far away
    softMiss: 0.15,       // and are dropped this much less often
    softSlip: 0.035,      // but nobody is perfect: even the easiest one is dropped this often
    openSand: 1.3,        // extra chance of dropping a spike they had to run flat out for
    diveSpeed: 7.5,
    diveTime: 0.34,
    diveRecover: 0.5,
    diveReach: 1.05,      // how far from the hands a diver still gets the ball
    diveRange: 2.5,       // computer players dive for balls up to this far outside their normal reach
    diveRush: 0.72,       // they also dive when the run takes more than this share of the time there is
    diveTry: 0.7,         // how often they go for one
    diveTouch: 0.52,      // how clean a dig from a dive is
    diveMiss: 1.35,       // chance of not holding on to a hard ball in a dive, compared with a normal dig
    body: 0.42,           // a dropped ball this close to somebody's middle hits them
    daze: 1.2,            // and leaves them seeing stars, unable to move or play, for this long
    feel: { drop: 1, angry: 1.3, star: 1.4 },   // how long a small reaction lasts: dropping a ball, having one stolen, winning the point with a spike
    touchGap: 0.25,       // shortest time between two touches by the same team
    blockGap: 0.4,        // a blocker may play the ball again, but only back on the sand and this long after the block
    floaty: 0.12,         // a slow ball that drifts over (not a spike or serve) is dropped this much less often than a fast one
    backup: 1.5,          // when your ball is further from you than this, the nearest teammate runs over too, in case you can't get it
    // A block that comes straight back: how fast it goes away from the net and down (from, plus up to), the extra time computer players
    // need to react, and how often they drop it even when they get there (average perception). `touched`: the same for a ball that goes on past the block.
    stuffed: { out: [3.6, 2.8], down: [2.6, 2.4], react: 0.08, drop: 0.3, touched: 0.12 },
    // Coming down from a block: nobody can receive in the air, computer players need `wait` seconds on the sand before they can go for a
    // ball, and for `time` seconds they drop hard ones more often (`drop`) and your own receives are less clean (`you`). Both fade away.
    fromBlock: { wait: 0.16, time: 0.9, drop: 0.45, you: 0.4 },
    surprise: 0.12,       // extra time teammates need to react to a ball that comes off somebody's body
    blockHalfWidth: 0.6,
    hold: { bump: 0.05, dive: 0.04, set: 0.075, spike: 0.035 },   // how long the ball presses against the hands or arms
    fiveGap: 0.8,         // how far apart two people stand for a high five
  },

  human: {
    spikeSlow: 11.5, spikeFast: 17,
    setShare: 0.62,       // how often a teammate sets you rather than somebody else (3v3 and up)
    setRunYou: 3, setRunOthers: 2,   // at most this many sets in a row to you, or to the others
    receiveBias: 0.25,    // seconds of head start when deciding whose ball it is
    nearer: 0.4,          // a teammate this much closer to the ball (metres) takes it instead of you
  },

  // Aiming: the mouse turns your view left or right, and serves and spikes go the way you look.
  aim: {
    view: 14, serve: 9,                                   // furthest turn to each side, in degrees
    // how deep shots land, as a share of the far court: anywhere in this range, or the short one while S is held
    depth: { spike: [0.4, 0.84], serve: [0.42, 0.86], over: [0.3, 0.8] },
    short: { spike: [0.3, 0.42], serve: [0.3, 0.42], over: [0.2, 0.34] },
    tip: 3.2,                                             // metres past the net
  },

  shot: {
    passApex: 4.7, setApex: 4.7, overApex: 4.3,           // how high a clean pass or set goes
    // A poor one comes out too low (less time to get there) or too high (a longer wait): metres under or over, for the worst touch
    loft: { pass: [0.9, 1.1], set: [0.75, 0.9], clean: 0.92, worst: 0.42, wobble: 0.12 },
    // How messy a first touch comes off, 0 (clean) to 1 (all over the place). It adds up from how hard the ball was, how far they
    // ran, diving, and luck; perception and (for you) timing take some of it away. Below `calm` nobody notices.
    mess: {
      from: 7.6, to: 12.5,       // ball speed (m/s) where a spike starts to be hard to control, and where it is as hard as it gets
      serve: 0.45, block: 0.7, // serves and balls off a block count this much of that
      heat: 1.2, run: 0.4, dive: 0.25, poor: 0.5, luck: 0.2,   // the most each adds (poor: a badly timed touch)
      control: 0.52, timing: 0.33,     // share of the heat a stat of 10, or perfect timing, takes away
      steady: 0.6,               // the same for running and diving (control)
      calm: 0.18,
      botch: 0.9,             // what a pass that simply goes wrong adds (see below)
      stay: 0.8,              // the worst ones stay back with the passer instead of reaching the net, by this share
      stray: 5,               // and land up to about this far (metres) from where they should
      low: 2.4,               // and come out up to this much lower, so there is less time to get there
      shock: 0.1,            // extra time (seconds) teammates need to read the worst ones
      over: 0.22,             // chance that the very worst go over the net by accident
    },
    // Passes and sets that simply go wrong: how often for average control (about three times that at 1,
    // hardly ever at 10), how much more often the hardest ones do (half as often when easy), and how far off such a set is.
    botch: 0.07, botchHard: 2.5, botchSet: 1.9,
    // When a second touch is too late to be a set, it only keeps the ball alive, and the third has to send it over.
    scramble: { bump: 0.42, low: 0.65, run: 0.6, dive: 0.7, far: 0.13, control: 0.25, luck: 0.17, limit: 0.48, over: 0.12, stray: 1.3,
      loose: 0.05, rushed: 0.3 },     // a set from far back (per metre) or on the run is less accurate,
    // A clean pass and a clean set make the spike after them harder. Each counts from `from` (nothing) to `full` touch quality.
    // power: the most they add together; pass, set: the share each earns alone; the rest only comes from both being good.
    combo: { power: 0.25, from: 0.5, full: 0.92, pass: 0.25, set: 0.3 },
    spikeY: 2.95,         // ball height the AI spikes at
    serveY: 2.2,
    setY: 2.05,           // ball height for an overhead set
    // Who gets the ball leans on their card, but luck still has a say: how much 5 points of control count when picking who to pass to,
    // and 5 points of strength when picking who to set, against a random 0 to 1. `you`: the same for how often you are the one set.
    lean: { control: 0.7, strength: 0.7, you: 0.25, mine: 0.4 },
    setterZ: 1.5,         // distance from the net the first pass aims for
    attackZ: 1.6,         // the best distance from the net for a set: a step off it. Setters aim here
    setOff: 0.5,          // how far sets stray from that, closer or deeper, for an average setter
    setOffControl: 0.6,   // how much a setter's control shrinks (or grows) that
    setWide: 0.35,        // how far they stray to either side
    tight: 0.9,           // a spike this close to the net is the easiest to block; the danger is gone at attackZ
    openBlock: 0.32,      // size of the block against a spike with room around the hands, compared with a full one
    tightBlock: 0.88,     // how much bigger and firmer the block is against a tight spike
    deepFrom: 1.8, deepTo: 2.8,   // spikes from further back than this get weaker and flatter, most at deepTo
    deepPower: 0.45, deepAngle: 0.25,   // share of the power lost there, and how much of the short, steep court is out of reach
  },

  // speed: run speed · react: delay before moving · q: ball control 0..1 · aimErr: metres
  // spike: m/s · options: targets considered · whiff: misses on fast balls · netErr: spikes into net
  // block: chance to go up · serveErr: metres · servePower 0..1 · judge: metres misjudging out balls
  skill: {
    easy:   { speed: 4.0, react: 0.36, q: 0.62, aimErr: 0.9,  spike: 9.5,  options: 1, whiff: 0.95, netErr: 0.13, block: 0.35, serveErr: 1.3, servePower: 0.2,  judge: 0.8 },
    medium: { speed: 4.7, react: 0.26, q: 0.76, aimErr: 0.7,  spike: 12,   options: 3, whiff: 0.64, netErr: 0.1,  block: 0.65, serveErr: 1.1, servePower: 0.5,  judge: 0.4 },
    hard:   { speed: 5.4, react: 0.18, q: 0.87, aimErr: 0.5,  spike: 14.5, options: 7, whiff: 0.52, netErr: 0.07, block: 0.9,  serveErr: 0.85, servePower: 0.8,  judge: 0.15 },
  },
  // How much a stat of 10 changes things compared with an average 5 (a stat of 1 does about as much the other way).
  stats: {
    speed: 0.36,          // running, and how fast they get going
    power: 0.28,          // spike and serve speed
    touch: 0.12,          // clean passes and sets (control)
    digTouch: 0.05,       // timing blocks (perception)
    dive: 0.24,           // dive speed and reach (perception)
    diveRange: 0.45,      // how far away a ball they will dive for (perception)
    diveTouch: 0.24,      // clean digs from a dive (perception)
    diveHold: 0.75,       // holding on to a hard ball in a dive (perception)
    aim: 0.5,             // accuracy of spikes, sets and serves
    react: 0.2,           // time before moving
    dig: 0.4,             // hard balls missed
    block: 0.32,          // a block holding, or being spiked through, by strength against strength
  },
  // Your AI teammates' skill at each difficulty.
  mates: { easy: 'medium', medium: 'medium', hard: 'hard' },
};
